
import { z } from "zod";

export const PostgresConfigSchema = z.object({
  host: z.string().min(1),

  port: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535),

  username: z.string().min(1),

  password: z.string(),

  database: z.string().min(1)
});

export type PostgresConfig = z.infer<
  typeof PostgresConfigSchema
>;
