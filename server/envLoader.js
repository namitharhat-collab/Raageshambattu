import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Absolute project root directory, independent of process.cwd() or folder name.
 */
export const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Load environment variables from .env if present without overwriting existing
 * process.env values. Supports both Node >=20.12 (process.loadEnvFile) and older runtimes.
 */
export function loadEnv(baseDir = ROOT_DIR) {
  const envPath = path.join(baseDir, '.env');
  if (!fs.existsSync(envPath)) return false;

  if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
      return true;
    } catch {
      // Fall back to manual parser below
    }
  }

  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
    return true;
  } catch {
    return false;
  }
}
