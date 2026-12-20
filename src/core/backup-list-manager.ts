
import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import { resolve, join } from "node:path";

interface BackupMetadata {
  fileName: string;
  filePath: string;
  database: string;
  createdAt: string;
  sizeBytes: number;
  format: string;
  compression: string;
  tocEntries: number;
  sourceVersion: string;
  dumpVersion: string;
}

interface ProcessResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function inspectArchive(
  executable: string,
  filePath: string,
): Promise<ProcessResult> {
  return new Promise((resolveProcess, rejectProcess) => {
    const child = spawn(executable, ["--list", filePath], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (chunk: Buffer) => {
      // Archive metadata is at the beginning of the output.
      if (stdout.length < 16 * 1024) {
        stdout = (stdout + chunk.toString()).slice(0, 16 * 1024);
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-16 * 1024);
    });

    child.once("error", (error) => {
      if ("code" in error && error.code === "ENOENT") {
        rejectProcess(
          new Error(
            "pg_restore was not found. Install PostgreSQL client tools or configure PG_RESTORE_PATH.",
          ),
        );
        return;
      }

      rejectProcess(error);
    });

    child.once("close", (code) => {
      resolveProcess({ code, stdout, stderr });
    });
  });
}

function extract(
  content: string,
  pattern: RegExp,
  fallback = "Unknown",
): string {
  return content.match(pattern)?.[1]?.trim() ?? fallback;
}

export async function listPostgresBackups(
  directory = "./backups",
): Promise<BackupMetadata[]> {
  const backupDirectory = resolve(directory);

  const executable = process.env.PG_RESTORE_PATH || "pg_restore";

  let entries;

  try {
    entries = await readdir(backupDirectory, {
      withFileTypes: true,
    });
  } catch {
    throw new Error(
      `Backup directory does not exist or cannot be accessed: ${backupDirectory}`,
    );
  }

  const backupFiles = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.toLowerCase().endsWith(".dump"),
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const backups: BackupMetadata[] = [];

  for (const entry of backupFiles) {
    const filePath = join(backupDirectory, entry.name);
    const fileStats = await stat(filePath);

    if (fileStats.size === 0) {
      continue;
    }

    const inspection = await inspectArchive(
      executable,
      filePath,
    );

    if (inspection.code !== 0) {
      console.warn(
        `Skipping invalid archive: ${entry.name}`,
      );
      continue;
    }

    const content = inspection.stdout;

    const database = extract(
      content,
      /^\s*;\s*dbname:\s*(.+)$/mi,
    );

    const createdAt = extract(
      content,
      /^\s*;\s*Archive created at\s+(.+)$/mi,
    );

    const tocEntries = Number(
      extract(
        content,
        /^\s*;\s*TOC Entries:\s*(\d+)/mi,
        "0",
      ),
    );

    backups.push({
      fileName: entry.name,
      filePath,
      database,
      createdAt,
      sizeBytes: fileStats.size,
      format: extract(
        content,
        /^\s*;\s*Format:\s*(.+)$/mi,
      ),
      compression: extract(
        content,
        /^\s*;\s*Compression:\s*(.+)$/mi,
      ),
      tocEntries,
      sourceVersion: extract(
        content,
        /^\s*;\s*Dumped from database version:\s*(.+)$/mi,
      ),
      dumpVersion: extract(
        content,
        /^\s*;\s*Dumped by pg_dump version:\s*(.+)$/mi,
      ),
    });
  }

  return backups.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() -
      new Date(a.createdAt).getTime(),
  );
}
