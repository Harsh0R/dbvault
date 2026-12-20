
import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { Client } from "pg";

import { loadPostgresConfig } from "../config/index.js";

interface RestoreResult {
  success: boolean;
  database: string;
  backupFile: string;
  durationMs: number;
  clean: boolean;
}

interface ProcessResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

interface RestoreOptions {
  clean?: boolean;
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
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (chunk: Buffer) => {
      if (stdout.length < 64 * 1024) {
        stdout = (stdout + chunk.toString()).slice(0, 64 * 1024);
      }
    });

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
      resolveProcess({ code, stdout, stderr });
    });
  });
}

async function checkTargetDatabase(
  database: string,
  config: ReturnType<typeof loadPostgresConfig>,
): Promise<boolean> {
  const client = new Client({
    host: config.host,
    port: config.port,
    user: config.username,
    password: config.password,
    database,
    connectionTimeoutMillis: 5000,
    application_name: "dbvault-restore-check",
  });

  try {
    await client.connect();

    const result = await client.query<{ has_user_objects: boolean }>(`
      SELECT (
        EXISTS (
          SELECT 1
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
            AND n.nspname NOT LIKE 'pg_toast%'
            AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
        )
        OR EXISTS (
          SELECT 1
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
            AND n.nspname NOT LIKE 'pg_toast%'
        )
        OR EXISTS (
          SELECT 1
          FROM pg_namespace
          WHERE nspname NOT IN (
            'pg_catalog',
            'information_schema',
            'public'
          )
          AND nspname NOT LIKE 'pg_toast%'
        )
        OR EXISTS (
          SELECT 1
          FROM pg_extension
          WHERE extname <> 'plpgsql'
        )
        OR EXISTS (
          SELECT 1
          FROM pg_type t
          JOIN pg_namespace n ON n.oid = t.typnamespace
          WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
            AND n.nspname NOT LIKE 'pg_toast%'
            AND t.typtype IN ('e', 'd', 'r')
        )
      ) AS has_user_objects;
    `);

    return result.rows[0].has_user_objects;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function restorePostgresBackup(
  backupFile: string,
  database: string,
  options: RestoreOptions = {},
): Promise<RestoreResult> {
  const config = loadPostgresConfig();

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

  if (!backupStats.isFile() || backupStats.size === 0) {
    throw new Error("Backup must be a non-empty file.");
  }

  const executable = process.env.PG_RESTORE_PATH || "pg_restore";

  // Validate the archive and inspect its source database.
  const validation = await runPgRestore(
    executable,
    ["--list", backupPath],
    config.password,
  );

  if (validation.code !== 0) {
    throw new Error(
      `The backup archive is invalid or unreadable.\n${validation.stderr}`,
    );
  }

  const sourceMatch = validation.stdout.match(
    /^\s*;\s*dbname:\s*(.+?)\s*$/mi,
  );

  const sourceDatabase = sourceMatch?.[1];

  if (!sourceDatabase) {
    throw new Error(
      "Could not identify the source database in the backup archive.",
    );
  }

  if (sourceDatabase === database) {
    throw new Error(
      `Restore refused: target "${database}" is the source database. Choose a different target.`,
    );
  }

  // Check target connectivity and existing user objects.
  let hasUserObjects: boolean;

  try {
    hasUserObjects = await checkTargetDatabase(database, config);
  } catch (error) {
    throw new Error(
      `Could not connect to target database "${database}". ` +
      `Make sure it exists and your credentials have access. ` +
      `${error instanceof Error ? error.message : ""}`,
    );
  }

  if (hasUserObjects && !options.clean) {
    throw new Error(
      `Target database "${database}" already contains user objects. ` +
      `Restore refused. Use --clean only if you intend to replace ` +
      `objects included in this backup.`,
    );
  }

  const args = [
    "--no-password",
    "--exit-on-error",
    "--single-transaction",
    "--no-owner",
    "--no-acl",
    "--host", config.host,
    "--port", String(config.port),
    "--username", config.username,
    "--dbname", database,
  ];

  if (options.clean) {
    args.push("--clean", "--if-exists");
  }

  args.push(backupPath);

  const startedAt = Date.now();

  const result = await runPgRestore(
    executable,
    args,
    config.password,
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
    clean: options.clean ?? false,
  };
}
