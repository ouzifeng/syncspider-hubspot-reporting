// Local runner. Loads .env, then runs a report.
//   node scripts/run.js daily --dry     -> print message, do NOT post to Slack
//   node scripts/run.js weekly          -> build and post to Slack
//
// No dependencies: .env is parsed by hand.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadEnv() {
  try {
    const raw = readFileSync(join(__dirname, '..', '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    // no .env file, rely on real environment
  }
}

async function main() {
  loadEnv();
  const period = process.argv[2] === 'weekly' ? 'weekly' : 'daily';
  const dry = process.argv.includes('--dry');

  const { runReport } = await import('../lib/report.js');
  const { report, message, posted } = await runReport(period, { dry });

  console.log(`\n=== ${period.toUpperCase()} report (${report.dateLabel}, tz ${report.tz}) ===`);
  console.log(`Reps with rows: ${report.reps.length}`);
  for (const r of report.reps) {
    console.log(
      `  ${r.name.padEnd(20)} contacts=${r.contacts} companies=${r.companies} deals=${r.deals} ` +
        `dealValue=${r.dealValue} calls=${r.calls} emails=${r.emails} meetings=${r.meetings} ` +
        `notes=${r.notes} tasks=${r.tasks}`
    );
  }
  if (report.warnings.length) console.log('Warnings:', report.warnings.join('; '));

  if (dry) {
    console.log('\n--- Slack payload (dry run, not sent) ---');
    console.log(JSON.stringify(message, null, 2));
  } else {
    console.log(`\nPosted to Slack: ${posted}`);
  }
}

main().catch((err) => {
  console.error('\nFAILED:', err.message);
  process.exit(1);
});
