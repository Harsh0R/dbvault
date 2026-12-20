
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import {
  mkdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

import { loadPostgresConfig } from "../config/index.js";

interface BackupResult {
  success: boolean;
  database: string;
  backupFile: string;
  sizeBytes: number;
  durationMs: number;
}

export async function createPostgresBackup(
  outputDirectory = "./backups",
  databaseOverride?: string,
): Promise<BackupResult> {
  const config = loadPostgresConfig();

  const database = databaseOverride ?? config.database;

  if (!database || !/^[a-zA-Z0-9_-]+$/.test(database)) {
    throw new Error("Invalid PostgreSQL database name.");
  }

  const directory = resolve(outputDirectory);
  await mkdir(directory, { recursive: true });

  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-");

  const fileName = `${database}_${timestamp}_${randomUUID().slice(0, 8)}.dump`;

  const finalPath = join(directory, fileName);
  const temporaryPath = `${finalPath}.partial`;

  const startedAt = Date.now();

  const executable = process.env.PG_DUMP_PATH || "pg_dump";

  const args = [
    "--format=custom",
    "--no-owner",
    "--no-acl",
    "--no-password",
    "--host", config.host,
    "--port", String(config.port),
    "--username", config.username,
    "--dbname", database,
  ];

  const child = spawn(executable, args, {
    env: {
      ...process.env,
      PGPASSWORD: config.password,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  let stderr = "";

  child.stderr?.on("data", (chunk: Buffer) => {
    // Keep only the last 64 KB of error output.
    stderr = (stderr + chunk.toString()).slice(-64 * 1024);
  });

  const exitPromise = new Promise<{
    code: number | null;
    signal: NodeJS.Signals | null;
  }>((resolveExit, rejectExit) => {
    child.once("error", rejectExit);

    child.once("close", (code, signal) => {
      resolveExit({ code, signal });
    });
  });

  try {
    if (!child.stdout) {
      throw new Error("Could not read pg_dump output.");
    }

    const writePromise = pipeline(
      child.stdout,
      createWriteStream(temporaryPath, { flags: "wx" }),
    );

    const [_, exit] = await Promise.all([
      writePromise,
      exitPromise,
    ]);

    if (exit.code !== 0) {
      throw new Error(
        `pg_dump failed (exit code: ${exit.code}).\n${stderr}`,
      );
    }

    const backupStats = await stat(temporaryPath);

    if (backupStats.size === 0) {
      throw new Error("Backup file is empty.");
    }

    // Publish the backup only after pg_dump succeeds.
    await rename(temporaryPath, finalPath);

    return {
      success: true,
      database,
      backupFile: finalPath,
      sizeBytes: backupStats.size,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    child.kill();

    await rm(temporaryPath, { force: true }).catch(() => {});

    if (
      error instanceof Error &&
      error.message.includes("ENOENT")
    ) {
      throw new Error(
        "pg_dump was not found. Install PostgreSQL client tools or configure PG_DUMP_PATH.",
      );
    }

    throw error;
  }
}
