
import "dotenv/config";

import {
  PostgresConfigSchema,
  type PostgresConfig
} from "./postgres.schema.js";

export function loadPostgresConfig(): PostgresConfig {
  const result = PostgresConfigSchema.safeParse({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });

  if (!result.success) {
    throw new Error(
      `Invalid PostgreSQL configuration:\n${result.error.message}`
    );
  }

  return result.data;
}
