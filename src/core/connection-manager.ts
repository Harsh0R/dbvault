
import { loadPostgresConfig } from "../config/index.js";

import { PostgresAdapter } from "../adapters/postgres/postgres.adapter.js";

import { getPostgresConnectionError } from "../adapters/postgres/postgres.errors.js";

import { logger } from "../logger/index.js";

export async function testDatabaseConnection(): Promise<void> {
  try {
    const config = loadPostgresConfig();

    if (process.env.DB_TYPE !== "postgres") {
      throw new Error(
        "Currently only PostgreSQL connections are supported."
      );
    }

    const adapter = new PostgresAdapter(config);

    logger.info("Testing PostgreSQL connection...");

    const result = await adapter.testConnection();

    logger.info({
      database: result.database,
      responseTimeMs: result.responseTimeMs
    }, "PostgreSQL connection successful");

    console.log("\nDBVault v0.1.0");
    console.log("\nDatabase: PostgreSQL");
    console.log(`Database name: ${result.database}`);
    console.log(`Server version: ${result.serverVersion}`);
    console.log(`Response time: ${result.responseTimeMs} ms`);
    console.log("\nConnection test completed successfully.");
  } catch (error) {
    const message =
      error instanceof Error &&
      error.message.startsWith("Invalid PostgreSQL configuration:")
        ? error.message
        : getPostgresConnectionError(error);

    logger.error({ err: error }, "Database connection failed");

    console.error("\n[ERROR]", message);

    process.exitCode = 1;
  }
}
