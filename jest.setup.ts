/**
 * Jest global setup
 *
 * Loads environment variables from .env file for test environment
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load .env.test file for tests (fallback to .env if not found)
import { existsSync } from 'fs';
const envTestFile = resolve(__dirname, '.env.test');
const envFile = existsSync(envTestFile) ? envTestFile : resolve(__dirname, '.env');
try {
  const envContent = readFileSync(envFile, 'utf8');
  envContent.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...valueParts] = trimmed.split('=');
      if (key) {
        process.env[key.trim()] = valueParts.join('=').trim();
      }
    }
  });
} catch (error) {
  console.warn('No .env file found for tests, using existing environment variables');
}
