
import { Command } from "commander";

import { testDatabaseConnection } from "./core/connection-manager.js";
import { createPostgresBackup } from "./core/backup-manager.js";
import { restorePostgresBackup } from "./core/restore-manager.js";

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
  .option("-d, --database <name>", "Target database (defaults to DB_NAME)")
  .action(async (backupFile, options) => {
    try {
      console.log("\nStarting PostgreSQL restore...\n");

      const result = await restorePostgresBackup(
        backupFile,
        options.database,
      );

      console.log("Restore completed successfully!\n");
      console.log(`Target database: ${result.database}`);
      console.log(`Backup file: ${result.backupFile}`);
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
  .description("List available backups")
  .action(() => {
    console.log("Backup listing will be implemented next.");
  });

program.parse();
