// Lists every HubSpot owner with their ID, name, and email so you can pick
// which sales people to include in OWNER_IDS.
//   node scripts/owners.js
//
// Reuses the .env loader pattern from run.js (no dependencies).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadEnv() {
  try {
    const raw = readFileSync(join(__dirname, '..', '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq === -1) continue;
      const key = t.slice(0, eq).trim();
      let val = t.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    // no .env, use real environment
  }
}

async function main() {
  loadEnv();
  const { getOwners } = await import('../lib/hubspot.js');
  const owners = await getOwners();

  console.log(`\nFound ${owners.size} owners:\n`);
  console.log('ID'.padEnd(12) + 'Name'.padEnd(26) + 'Email');
  console.log('-'.repeat(70));
  for (const [id, o] of owners) {
    console.log(String(id).padEnd(12) + o.name.padEnd(26) + o.email);
  }
  console.log(
    '\nCopy the IDs of the sales people you want into .env, e.g.:\n  OWNER_IDS=12345678,23456789,34567890\n'
  );
}

main().catch((err) => {
  console.error('\nFAILED:', err.message);
  process.exit(1);
});
