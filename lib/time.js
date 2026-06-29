// Timezone-aware date helpers. No dependencies.
// Vercel functions run in UTC, so we compute report windows against a
// configurable IANA timezone (REPORT_TZ) instead of the server clock.

// Offset in ms between the given IANA tz and UTC at a specific instant.
function tzOffsetMs(tz, date) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(date).reduce((acc, p) => {
    acc[p.type] = p.value;
    return acc;
  }, {});
  const asUTC = Date.UTC(
    +parts.year,
    +parts.month - 1,
    +parts.day,
    +parts.hour,
    +parts.minute,
    +parts.second
  );
  return asUTC - date.getTime();
}

// Epoch ms for a wall-clock time in the given tz.
function zonedTimeToEpoch(y, mo, d, h, mi, s, tz) {
  const utcGuess = Date.UTC(y, mo - 1, d, h, mi, s);
  const offset = tzOffsetMs(tz, new Date(utcGuess));
  return utcGuess - offset;
}

// Epoch ms for 00:00:00 of the calendar day that `now` falls on, in `tz`.
export function startOfDayInTz(tz, now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const [y, m, d] = fmt.format(now).split('-').map(Number);
  return zonedTimeToEpoch(y, m, d, 0, 0, 0, tz);
}

const DAY = 24 * 60 * 60 * 1000;

// Returns { startMs, endMs, label } for the report period.
// daily  = the previous full calendar day.
// weekly = the previous 7 full calendar days.
export function getPeriod(period, tz, now = new Date()) {
  const todayStart = startOfDayInTz(tz, now);
  const endMs = todayStart;
  if (period === 'weekly') {
    // Step back ~6.5 days then snap to start of that day to dodge DST drift.
    const startMs = startOfDayInTz(tz, new Date(todayStart - 6.5 * DAY));
    return { startMs, endMs, label: 'Last 7 days', period };
  }
  // daily (default)
  const startMs = startOfDayInTz(tz, new Date(todayStart - 0.5 * DAY));
  return { startMs, endMs, label: 'Yesterday', period };
}

// "Mon 23 Jun 2026" style label for a given epoch ms in tz.
export function formatDate(ms, tz) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}
