
import { Command } from "commander";

import { testDatabaseConnection } from "./core/connection-manager.js";

const program = new Command();

program
  .name("dbvault")
  .description("Universal database backup and restore CLI")
  .version("0.1.0");

program
  .command("backup")
  .description("Create a database backup")
  .option("-d, --database <name>", "Database connection name")
  .option("-t, --type <type>", "Backup type", "full")
  .option("-o, --output <directory>", "Backup output directory")
  .action((options) => {
    console.log("Backup command received");
    console.log(options);
  });

program
  .command("restore")
  .description("Restore a database from a backup")
  .argument("<backup-file>", "Backup file path")
  .action((backupFile) => {
    console.log("Restore command received");
    console.log("Backup file:", backupFile);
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
