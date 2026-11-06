import { z } from "zod";

/**
 * Every setting the API reads from the environment, validated once at startup.
 * The process refuses to start on a missing or weak value rather than run insecurely.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3101),
  /** loopback by default; the Docker image sets 0.0.0.0 (only Caddy can reach it there) */
  HOST: z.string().default("127.0.0.1"),
  DATABASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(48, "SESSION_SECRET must be at least 48 characters"),
  /** origins allowed to call the API with cookies, comma-separated. Same-origin behind Caddy in production. */
  APP_ORIGINS: z.string().default("http://localhost:3100"),
  /** false only for plain-http LAN installs without TLS (not recommended) */
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  /** number of reverse proxies in front of the API (Caddy = 1) */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  BACKUP_DIR: z.string().default("./backups"),
  /** product photos, served read-only at /api/media/* */
  MEDIA_DIR: z.string().default("./media"),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment:\n${problems}`);
  }
  return parsed.data;
}

export const ENV = Symbol("ENV");
