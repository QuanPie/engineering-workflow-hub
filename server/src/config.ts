import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

if (process.env.NODE_ENV !== "test" && process.env.NODE_ENV !== "production" && typeof process.loadEnvFile === "function") {
  const rootEnv = join(__dirname, "..", "..", ".env");
  if (existsSync(rootEnv)) {
    try {
      process.loadEnvFile(rootEnv);
    } catch {
      /* ignore malformed .env */
    }
  }
}

export const DATABASE_PATH =
  process.env.DATABASE_PATH ?? join(__dirname, "..", "data", "app.db");

export const UPLOAD_DIR =
  process.env.UPLOAD_DIR ?? join(__dirname, "..", "data", "uploads");
