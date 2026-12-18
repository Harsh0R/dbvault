
import { Client } from "pg";

import type {
  DatabaseAdapter,
  ConnectionTestResult
} from "../database-adapter.js";

import type { PostgresConfig } from "../../config/postgres.schema.js";

export class PostgresAdapter implements DatabaseAdapter {
  constructor(
    private readonly config: PostgresConfig
  ) {}

  async testConnection(): Promise<ConnectionTestResult> {
    const client = new Client({
      host: this.config.host,
      port: this.config.port,
      user: this.config.username,
      password: this.config.password,
      database: this.config.database,

      connectionTimeoutMillis: 5000,
      statement_timeout: 5000,

      application_name: "dbvault"
    });

    const startTime = performance.now();

    try {
      await client.connect();

      const result = await client.query(`
        SELECT
          version() AS version,
          current_database() AS database
      `);

      const responseTimeMs = Math.round(
        performance.now() - startTime
      );

      return {
        success: true,
        database: result.rows[0].database,
        serverVersion: result.rows[0].version,
        responseTimeMs
      };
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}
