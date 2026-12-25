import path from "node:path";
import dotenv from "dotenv";

// Load .env.local first (matching Next.js precedence), then .env as fallback.
// Existing shell environment variables always take precedence (override: false).
dotenv.config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });
dotenv.config({ path: path.resolve(process.cwd(), ".env"), quiet: true });
