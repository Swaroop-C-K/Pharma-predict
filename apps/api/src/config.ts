import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(16, "SESSION_SECRET must be at least 16 chars"),
  // Defaults to true in production. Set false ONLY for a plain-http local stack (docker compose on localhost).
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  WEB_ORIGIN: z.string().default("http://localhost:5173"),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().default(10),
  ALLOW_REAL_DATA: z.enum(["true", "false"]).default("false"),
  TURNSTILE_SECRET: z.string().optional(),
  COLLECTOR_CODES: z.string().default("DEMO-COLLECTOR"),
  APPROVED_CONSENT_VERSIONS: z.string().default("SYNTHETIC-1.0"),
  SUBMISSION_RATE_LIMIT_MAX: z.coerce.number().default(30),
  STAGING_RETENTION_DAYS: z.coerce.number().default(90),
  FILE_STORAGE_DIR: z.string().default("./storage-private"),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(200),
});

export const config = schema.parse(process.env);
import path from "node:path";
import { fileURLToPath } from "node:url";
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
// Relative storage paths resolve against the repo root so the API and the worker always agree on the folder.
export const storageRoot = path.isAbsolute(config_dir()) ? config_dir() : path.resolve(repoRoot, config_dir());
function config_dir() { return process.env.FILE_STORAGE_DIR ?? "./storage-private"; }
export const isProd = config.NODE_ENV === "production";
export const cookieSecure = config.COOKIE_SECURE ? config.COOKIE_SECURE === "true" : isProd;

export const list = (csv: string) => csv.split(",").map((s) => s.trim()).filter(Boolean);
