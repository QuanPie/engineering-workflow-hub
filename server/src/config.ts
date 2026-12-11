import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

export const DATABASE_PATH =
  process.env.DATABASE_PATH ?? join(__dirname, "..", "data", "app.db");

export const UPLOAD_DIR =
  process.env.UPLOAD_DIR ?? join(__dirname, "..", "data", "uploads");
