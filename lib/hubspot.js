// Minimal HubSpot CRM API client. Uses built-in fetch (Node 18+).

const BASE = 'https://api.hubapi.com';
const MAX_PAGES = Number(process.env.HUBSPOT_MAX_PAGES || 100); // 100 pages = 10k records per object

function token() {
  const t = process.env.HUBSPOT_TOKEN;
  if (!t) throw new Error('HUBSPOT_TOKEN is not set');
  return t;
}

async function hsFetch(path, options = {}, attempt = 0) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token()}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  // Back off on rate limit (429) or transient 5xx.
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    const retryAfter = Number(res.headers.get('Retry-After')) || 0;
    const waitMs = retryAfter ? retryAfter * 1000 : 500 * 2 ** attempt;
    await new Promise((r) => setTimeout(r, waitMs));
    return hsFetch(path, options, attempt + 1);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HubSpot ${options.method || 'GET'} ${path} -> ${res.status}: ${body.slice(0, 500)}`);
  }
  return res.json();
}

// Map of owner id -> { name, email } for all active owners.
export async function getOwners() {
  const owners = new Map();
  let after;
  do {
    const qs = new URLSearchParams({ limit: '100' });
    if (after) qs.set('after', after);
    const data = await hsFetch(`/crm/v3/owners/?${qs.toString()}`);
    for (const o of data.results || []) {
      const name = [o.firstName, o.lastName].filter(Boolean).join(' ').trim() || o.email || `Owner ${o.id}`;
      owners.set(String(o.id), { name, email: o.email || '' });
    }
    after = data.paging?.next?.after;
  } while (after);
  return owners;
}

// Page through the search API for an object created/active in [startMs, endMs).
// Returns { results: [...], truncated: bool }.
export async function searchInRange(objectType, dateProp, startMs, endMs, properties) {
  const results = [];
  let after;
  let pages = 0;
  let truncated = false;

  do {
    const body = {
      filterGroups: [
        {
          filters: [
            { propertyName: dateProp, operator: 'GTE', value: String(startMs) },
            { propertyName: dateProp, operator: 'LT', value: String(endMs) },
          ],
        },
      ],
      properties,
      sorts: [{ propertyName: dateProp, direction: 'ASCENDING' }],
      limit: 100,
      ...(after ? { after } : {}),
    };
    const data = await hsFetch(`/crm/v3/objects/${objectType}/search`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    for (const r of data.results || []) results.push(r.properties || {});
    after = data.paging?.next?.after;
    pages += 1;
    if (after && pages >= MAX_PAGES) {
      truncated = true;
      break;
    }
  } while (after);

  return { results, truncated };
}
