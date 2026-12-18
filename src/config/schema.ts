
import { z } from "zod";

export const DatabaseConfigSchema = z.object({
  type: z.enum([
    "postgres",
    "mysql",
    "mongodb",
    "sqlite"
  ]),

  host: z.string().optional(),

  port: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .optional(),

  username: z.string().optional(),

  password: z.string().optional(),

  database: z.string().min(1),

  connectionString: z.string().optional()
});

export type DatabaseConfig = z.infer<
  typeof DatabaseConfigSchema
>;
