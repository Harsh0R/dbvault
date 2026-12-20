
import { Command } from "commander";

import { testDatabaseConnection } from "./core/connection-manager.js";
import { createPostgresBackup } from "./core/backup-manager.js";
import { restorePostgresBackup } from "./core/restore-manager.js";
import { createInterface } from "node:readline/promises";
import { listPostgresBackups } from "./core/backup-list-manager.js";

const program = new Command();

program
  .name("dbvault")
  .description("Universal database backup and restore CLI")
  .version("0.1.0");

program
  .command("backup")
  .description("Create a database backup")
  .option("-d, --database <name>", "Database name (defaults to DB_NAME)")
  .option("-t, --type <type>", "Backup type", "full")
  .option("-o, --output <directory>", "Backup output directory", "./backups")
  .action(async (options) => {
    try {
      if (options.type !== "full") {
        throw new Error(
          "Only full PostgreSQL backups are currently supported.",
        );
      }

      console.log("\nStarting PostgreSQL backup...\n");

      const result = await createPostgresBackup(
        options.output,
        options.database,
      );

      console.log("Backup completed successfully!\n");
      console.log(`Database: ${result.database}`);
      console.log(`Backup file: ${result.backupFile}`);
      console.log(`Size: ${(result.sizeBytes / 1024).toFixed(2)} KB`);
      console.log(`Duration: ${result.durationMs} ms`);
    } catch (error) {
      console.error(
        "\nBackup failed:",
        error instanceof Error ? error.message : error,
      );

      process.exitCode = 1;
    }
  });


program
  .command("restore <backup-file>")
  .description("Restore a PostgreSQL backup")
  .requiredOption(
    "-d, --database <name>",
    "Explicit target database name",
  )
  .option(
    "--clean",
    "Drop conflicting objects before restoring",
  )
  .option(
    "--yes",
    "Skip confirmation when using --clean",
  )
  .action(async (backupFile, options) => {
    try {
      if (options.yes && !options.clean) {
        throw new Error("--yes can only be used together with --clean.");
      }

      if (options.clean && !options.yes) {
        const readline = createInterface({
          input: process.stdin,
          output: process.stdout,
        });

        try {
          console.log("\nWARNING: Destructive restore operation.");
          console.log(
            "PostgreSQL may drop objects that conflict with the backup.",
          );
          console.log(
            "Objects not included in the backup will not automatically be removed.",
          );
          console.log(
            `Target database: ${options.database}`,
          );

          const answer = await readline.question(
            `\nType "${options.database}" to confirm: `,
          );

          if (answer !== options.database) {
            console.log("\nRestore cancelled.");
            return;
          }
        } finally {
          readline.close();
        }
      }

      console.log("\nStarting PostgreSQL restore...\n");

      const result = await restorePostgresBackup(
        backupFile,
        options.database,
        {
          clean: options.clean,
        },
      );

      console.log("\nRestore completed successfully!\n");
      console.log(`Target database: ${result.database}`);
      console.log(`Backup file: ${result.backupFile}`);
      console.log(`Clean mode: ${result.clean ? "Enabled" : "Disabled"}`);
      console.log(`Duration: ${result.durationMs} ms`);
    } catch (error) {
      console.error(
        "\nRestore failed:",
        error instanceof Error ? error.message : error,
      );

      process.exitCode = 1;
    }
  });


const dbCommand = program
  .command("db")
  .description("Manage database connections");

dbCommand
  .command("test")
  .description("Test database connectivity")
  .action(testDatabaseConnection);


program
  .command("list")
  .description("List available PostgreSQL backups")
  .option(
    "-p, --path <directory>",
    "Backup directory",
    "./backups",
  )
  .action(async (options) => {
    try {
      console.log("\nScanning PostgreSQL backups...\n");

      const backups = await listPostgresBackups(
        options.path,
      );

      if (backups.length === 0) {
        console.log("No valid PostgreSQL backups found.");
        return;
      }

      console.log(`Found ${backups.length} backup(s).\n`);

      for (const [index, backup] of backups.entries()) {
        console.log("========================================");
        console.log(`Backup #${index + 1}`);
        console.log("========================================");

        console.log(`File: ${backup.fileName}`);
        console.log(`Database: ${backup.database}`);
        console.log(`Created: ${backup.createdAt}`);
        console.log(
          `Size: ${(backup.sizeBytes / 1024).toFixed(2)} KB`,
        );
        console.log(`Format: ${backup.format}`);
        console.log(`Compression: ${backup.compression}`);
        console.log(`TOC entries: ${backup.tocEntries}`);
        console.log(`Source version: ${backup.sourceVersion}`);
        console.log(`Dump version: ${backup.dumpVersion}`);
        console.log("");
      }

      const totalBytes = backups.reduce(
        (total, backup) => total + backup.sizeBytes,
        0,
      );

      console.log("----------------------------------------");
      console.log(`Total backups: ${backups.length}`);
      console.log(
        `Total size: ${(totalBytes / 1024).toFixed(2)} KB`,
      );
    } catch (error) {
      console.error(
        "\nCould not list backups:",
        error instanceof Error ? error.message : error,
      );

      process.exitCode = 1;
    }
  });


program.parse();
