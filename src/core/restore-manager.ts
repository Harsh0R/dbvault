import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";

import { loadPostgresConfig } from "../config/index.js";

interface RestoreResult {
  success: boolean;
  database: string;
  backupFile: string;
  durationMs: number;
}

interface ProcessResult {
  code: number | null;
  stderr: string;
}

function runPgRestore(
  executable: string,
  args: string[],
  password: string,
): Promise<ProcessResult> {
  return new Promise((resolveProcess, rejectProcess) => {
    const child = spawn(executable, args, {
      env: {
        ...process.env,
        PGPASSWORD: password,
      },
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });

    let stderr = "";

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-64 * 1024);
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
      resolveProcess({ code, stderr });
    });
  });
}

export async function restorePostgresBackup(
  backupFile: string,
  databaseOverride?: string,
): Promise<RestoreResult> {
  const config = loadPostgresConfig();

  const database = databaseOverride ?? config.database;

  if (!database || !/^[a-zA-Z0-9_-]+$/.test(database)) {
    throw new Error("Invalid PostgreSQL target database name.");
  }

  const backupPath = resolve(backupFile);

  let backupStats;

  try {
    backupStats = await stat(backupPath);
  } catch {
    throw new Error(`Backup file does not exist: ${backupPath}`);
  }

  if (!backupStats.isFile()) {
    throw new Error("The backup path must point to a file.");
  }

  if (backupStats.size === 0) {
    throw new Error("The backup file is empty.");
  }

  const executable = process.env.PG_RESTORE_PATH || "pg_restore";

  const environment = {
    password: config.password,
  };

  // Validate that the file is a readable PostgreSQL archive.
  const validation = await runPgRestore(
    executable,
    ["--list", backupPath],
    environment.password,
  );

  if (validation.code !== 0) {
    throw new Error(
      `The backup archive is invalid or unreadable.\n${validation.stderr}`,
    );
  }

  const args = [
    "--no-password",
    "--exit-on-error",
    "--no-owner",
    "--no-acl",
    "--host", config.host,
    "--port", String(config.port),
    "--username", config.username,
    "--dbname", database,
    backupPath,
  ];

  const startedAt = Date.now();

  const result = await runPgRestore(
    executable,
    args,
    environment.password,
  );

  if (result.code !== 0) {
    throw new Error(
      `PostgreSQL restore failed (exit code: ${result.code}).\n${result.stderr}`,
    );
  }

  return {
    success: true,
    database,
    backupFile: backupPath,
    durationMs: Date.now() - startedAt,
  };
}