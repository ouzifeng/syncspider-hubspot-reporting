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

// Weekday for an instant in a tz: 0 = Sunday ... 6 = Saturday.
function weekdayInTz(tz, ms) {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(new Date(ms));
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[wd];
}

function isWeekend(tz, ms) {
  const d = weekdayInTz(tz, ms);
  return d === 0 || d === 6;
}

// Returns { startMs, endMs, label } for the report period.
// daily  = the previous working day (skips weekends; Monday reports Friday).
// weekly = the previous 7 full calendar days.
export function getPeriod(period, tz, now = new Date()) {
  const todayStart = startOfDayInTz(tz, now);

  if (period === 'weekly') {
    // Step back ~6.5 days then snap to start of that day to dodge DST drift.
    const startMs = startOfDayInTz(tz, new Date(todayStart - 6.5 * DAY));
    return { startMs, endMs: todayStart, label: 'Last 7 days', period };
  }

  // daily: walk back from yesterday until we land on a weekday.
  let dayStart = startOfDayInTz(tz, new Date(todayStart - 0.5 * DAY));
  let guard = 0;
  while (isWeekend(tz, dayStart) && guard < 7) {
    dayStart = startOfDayInTz(tz, new Date(dayStart - 0.5 * DAY));
    guard += 1;
  }
  const dayEnd = startOfDayInTz(tz, new Date(dayStart + 1.5 * DAY)); // start of the day after
  return { startMs: dayStart, endMs: dayEnd, label: 'Previous working day', period };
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
