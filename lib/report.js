// Builds the per-rep activity report and (optionally) posts it to Slack.

import { getOwners, searchInRange } from './hubspot.js';
import { getPeriod, formatDate } from './time.js';
import { buildSlackMessage, postToSlack } from './slack.js';

// Each metric maps to a HubSpot object + the property that marks "when it counts".
// createdate  -> when the record was created (contacts/companies/deals).
// hs_timestamp -> when the activity happened (calls/emails/meetings/notes/tasks).
const METRICS = [
  { key: 'contacts', object: 'contacts', dateProp: 'createdate', props: ['hubspot_owner_id'] },
  { key: 'companies', object: 'companies', dateProp: 'createdate', props: ['hubspot_owner_id'] },
  { key: 'deals', object: 'deals', dateProp: 'createdate', props: ['hubspot_owner_id', 'amount'] },
  { key: 'calls', object: 'calls', dateProp: 'hs_timestamp', props: ['hubspot_owner_id'] },
  { key: 'emails', object: 'emails', dateProp: 'hs_timestamp', props: ['hubspot_owner_id'] },
  { key: 'meetings', object: 'meetings', dateProp: 'hs_timestamp', props: ['hubspot_owner_id'] },
  { key: 'notes', object: 'notes', dateProp: 'hs_timestamp', props: ['hubspot_owner_id'] },
  { key: 'tasks', object: 'tasks', dateProp: 'hs_timestamp', props: ['hubspot_owner_id'] },
];

const ZERO = () => ({
  contacts: 0,
  companies: 0,
  deals: 0,
  dealValue: 0,
  calls: 0,
  emails: 0,
  meetings: 0,
  notes: 0,
  tasks: 0,
  total: 0,
});

// Sum of activity touches (deal value is reported separately, not in the touch count).
function touchTotal(r) {
  return r.contacts + r.companies + r.deals + r.calls + r.emails + r.meetings + r.notes + r.tasks;
}

export async function buildReport(period) {
  const tz = process.env.REPORT_TZ || 'UTC';
  const { startMs, endMs, label } = getPeriod(period, tz);

  const owners = await getOwners();

  // Optional allow-list: show exactly these owners (including idle ones).
  const onlyIds = (process.env.OWNER_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const byOwner = new Map(); // ownerId -> counters
  const ensure = (id) => {
    if (!byOwner.has(id)) byOwner.set(id, ZERO());
    return byOwner.get(id);
  };

  const warnings = [];

  for (const m of METRICS) {
    let results, truncated;
    try {
      ({ results, truncated } = await searchInRange(m.object, m.dateProp, startMs, endMs, m.props));
    } catch (err) {
      // One object type failing (e.g. a missing scope -> 403) must not kill the
      // whole report. Skip it, flag it, keep going.
      const missingScope = /403|scope/i.test(String(err.message));
      warnings.push(`${m.key} skipped (${missingScope ? 'missing scope / no access' : 'API error'})`);
      console.error(`metric ${m.key} failed:`, err.message);
      continue;
    }
    if (truncated) warnings.push(`${m.key} count was capped (too many records in range)`);
    for (const p of results) {
      const ownerId = String(p.hubspot_owner_id || 'unassigned');
      const row = ensure(ownerId);
      row[m.key] += 1;
      if (m.key === 'deals') row.dealValue += Number(p.amount || 0);
    }
  }

  // Decide which owners to show.
  let ids;
  if (onlyIds.length) {
    ids = onlyIds;
    onlyIds.forEach(ensure); // make sure idle reps appear with zeros
  } else {
    ids = [...byOwner.keys()].filter((id) => id !== 'unassigned' && byOwner.get(id) && touchTotal(byOwner.get(id)) > 0);
  }

  const reps = ids
    .map((id) => {
      const r = byOwner.get(id) || ZERO();
      const owner = owners.get(id);
      return {
        id,
        name: owner ? owner.name : id === 'unassigned' ? 'Unassigned' : `Owner ${id}`,
        ...r,
        total: touchTotal(r),
      };
    })
    .sort((a, b) => b.total - a.total || b.dealValue - a.dealValue);

  const totals = reps.reduce((acc, r) => {
    for (const k of Object.keys(ZERO())) acc[k] += r[k];
    return acc;
  }, ZERO());

  const unassigned = byOwner.get('unassigned');

  return {
    period,
    label,
    tz,
    startMs,
    endMs,
    dateLabel: period === 'weekly'
      ? `${formatDate(startMs, tz)} -> ${formatDate(endMs - 1, tz)}`
      : formatDate(startMs, tz),
    reps,
    totals,
    unassignedTouches: unassigned ? touchTotal(unassigned) : 0,
    warnings,
  };
}

// Build the report and post it. Pass { dry: true } to skip Slack and return the payload.
export async function runReport(period, { dry = false } = {}) {
  const report = await buildReport(period);
  const message = buildSlackMessage(report);
  if (dry) return { report, message, posted: false };
  await postToSlack(message);
  return { report, message, posted: true };
}
