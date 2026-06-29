// Formats the report as a Slack Block Kit message and posts it.
// Supports an Incoming Webhook (SLACK_WEBHOOK_URL) or a bot token
// (SLACK_BOT_TOKEN + SLACK_CHANNEL). Webhook takes priority if both are set.

function pad(str, width, right = false) {
  const s = String(str);
  if (s.length >= width) return s;
  const fill = ' '.repeat(width - s.length);
  return right ? fill + s : s + fill;
}

function money(n) {
  if (!n) return '0';
  const cur = process.env.CURRENCY || '';
  const v = Math.round(n).toLocaleString('en-GB');
  return cur ? `${cur}${v}` : v;
}

// Monospace leaderboard table. Columns kept short so it stays readable on mobile.
function buildTable(reps) {
  const headers = ['Rep', 'Contacts', 'Companies', 'Deals', 'Value', 'Calls', 'Emails', 'Meetings', 'Notes', 'Tasks'];
  const rows = reps.map((r) => [
    r.name.length > 18 ? r.name.slice(0, 17) + '…' : r.name,
    r.contacts,
    r.companies,
    r.deals,
    money(r.dealValue),
    r.calls,
    r.emails,
    r.meetings,
    r.notes,
    r.tasks,
  ]);

  const all = [headers, ...rows];
  const widths = headers.map((_, c) => Math.max(...all.map((row) => String(row[c]).length)));

  const line = (row) =>
    row.map((cell, c) => pad(cell, widths[c], c !== 0)).join('  ');

  const sep = widths.map((w) => '-'.repeat(w)).join('  ');
  return ['```', line(headers), sep, ...rows.map(line), '```'].join('\n');
}

export function buildSlackMessage(report) {
  const title = report.period === 'weekly' ? 'Weekly Sales Activity' : 'Daily Sales Activity';
  const t = report.totals;

  const summary =
    `*Totals* - ${t.contacts} contacts, ${t.companies} companies, ${t.deals} deals (${money(t.dealValue)}), ` +
    `${t.calls} calls, ${t.emails} emails, ${t.meetings} meetings, ${t.notes} notes, ${t.tasks} tasks`;

  const blocks = [
    {
      type: 'header',
      text: { type: 'plain_text', text: `:bar_chart: ${title}`, emoji: true },
    },
    {
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `${report.dateLabel}  -  timezone ${report.tz}` }],
    },
    { type: 'divider' },
  ];

  if (report.reps.length === 0) {
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: '_No activity recorded for any rep in this period._' },
    });
  } else {
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: buildTable(report.reps) } });
  }

  blocks.push({ type: 'section', text: { type: 'mrkdwn', text: summary } });

  const footNotes = [];
  if (report.unassignedTouches > 0) footNotes.push(`${report.unassignedTouches} unassigned activities not shown`);
  if (report.warnings.length) footNotes.push(...report.warnings);
  if (footNotes.length) {
    blocks.push({
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `:warning: ${footNotes.join(' | ')}` }],
    });
  }

  // text is the notification fallback shown in the sidebar / push.
  return { text: `${title} - ${report.dateLabel}`, blocks };
}

export async function postToSlack(message) {
  const webhook = process.env.SLACK_WEBHOOK_URL;
  if (webhook) {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Slack webhook -> ${res.status}: ${body.slice(0, 300)}`);
    }
    return;
  }

  const botToken = process.env.SLACK_BOT_TOKEN;
  const channel = process.env.SLACK_CHANNEL;
  if (botToken && channel) {
    const res = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${botToken}`,
      },
      body: JSON.stringify({ channel, ...message }),
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) throw new Error(`Slack chat.postMessage failed: ${data.error || res.status}`);
    return;
  }

  throw new Error('No Slack credentials. Set SLACK_WEBHOOK_URL, or SLACK_BOT_TOKEN + SLACK_CHANNEL.');
}
