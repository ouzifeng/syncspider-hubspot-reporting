# HubSpot Sales Activity -> Slack

Posts a per-rep sales activity leaderboard to Slack on a schedule:

- **Daily** report covering yesterday.
- **Weekly** report covering the last 7 days.

Each report shows, per sales rep: contacts created, companies created, deals created (and total value), calls, emails, meetings, notes, and tasks. Scheduled with Vercel Cron. No npm dependencies (Node 18+ built-in `fetch`).

```
api/cron/daily.js     cron endpoint -> daily report
api/cron/weekly.js    cron endpoint -> weekly report
lib/hubspot.js        HubSpot CRM API client
lib/report.js         pulls data, tallies per owner
lib/slack.js          formats + posts the Slack message
lib/time.js           timezone-aware report windows
lib/auth.js           verifies the Vercel cron secret
scripts/run.js        local runner (dry-run or live)
vercel.json           cron schedules + function timeout
```

---

## 1. Create a HubSpot Service Key

HubSpot has consolidated old "private apps" into Legacy Apps and now recommends
**Service Keys** for single-account, system-to-system API access. Use a Service Key.
It authenticates as a Bearer token exactly like the old private app token, so this
project needs no code changes. (Service Keys do not support webhooks, which is fine
here - this report only polls the CRM API on a schedule.)

1. In your normal HubSpot portal (the one with your CRM data, not a developer account),
   go to **Settings (gear icon) > Integrations > Service Keys**, or
   **Development > Keys > Service Keys** from the main sidebar.
2. Click **Create**. Name it e.g. `Sales Slack Reports`.
3. Grant these **read** scopes:
   - `crm.objects.contacts.read`
   - `crm.objects.companies.read`
   - `crm.objects.deals.read`
   - `crm.objects.owners.read`
   - `sales-email-read` (for logged emails)
   - read access for calls / meetings / notes / tasks if shown separately
4. Create the key and copy it (starts with `pat-na1-...`). This is your `HUBSPOT_TOKEN`.

> If the live run errors with a 403 on a specific object, the key is just missing that
> object's read scope. Add it to the Service Key and try again.
>
> Service Keys are in public beta (since Feb 2026). If you don't see the option yet,
> the legacy private app token still works in this project too - same Bearer header.

## 2. Create a Slack Incoming Webhook

1. Go to https://api.slack.com/apps and **Create New App > From scratch**. Pick your workspace.
2. In the app, open **Incoming Webhooks** and toggle it **On**.
3. Click **Add New Webhook to Workspace**, choose the target channel (e.g. `#sales-activity`), and **Allow**.
4. Copy the webhook URL (`https://hooks.slack.com/services/...`). This is your `SLACK_WEBHOOK_URL`.

> Prefer a bot that can @mention reps or post to several channels? Instead use a Bot Token (`xoxb-`) with the `chat:write` scope and set `SLACK_BOT_TOKEN` + `SLACK_CHANNEL`. Leave `SLACK_WEBHOOK_URL` blank to use it.

## 3. Test locally before deploying

```sh
cp .env.example .env      # then fill in the values
npm run dry:daily         # builds the report, prints it, does NOT post to Slack
npm run dry:weekly
```

When the numbers look right, do a real post:

```sh
npm run post:daily        # actually posts to Slack
```

## 4. Deploy to Vercel

```sh
npm i -g vercel           # if you don't have it
vercel                    # link/create the project
vercel --prod             # deploy
```

Then add the environment variables in **Vercel > Project > Settings > Environment Variables** (Production):

| Variable | Required | Notes |
|---|---|---|
| `HUBSPOT_TOKEN` | yes | Private App token (`pat-...`) |
| `SLACK_WEBHOOK_URL` | yes* | Incoming webhook URL |
| `SLACK_BOT_TOKEN` | * | Alternative to webhook |
| `SLACK_CHANNEL` | * | Required with bot token, e.g. `#sales-activity` |
| `REPORT_TZ` | recommended | IANA tz, e.g. `Europe/London`. Defaults to `UTC` |
| `CURRENCY` | optional | Deal value prefix, e.g. `£` |
| `OWNER_IDS` | optional | Comma-separated owner IDs to force-show (incl. idle reps) |
| `CRON_SECRET` | recommended | Long random string. Vercel auto-sends it on cron calls |

\* Provide either the webhook OR the bot token pair.

Redeploy after setting env vars (`vercel --prod`) so the functions pick them up.

## 5. Schedules

Defined in `vercel.json`, in **UTC**:

- Daily: `0 6 * * *` (06:00 UTC).
- Weekly: `0 6 * * 1` (Mondays 06:00 UTC).

Adjust the cron strings for your preferred send time. The report content window is measured against `REPORT_TZ`, independent of the cron trigger time.

> **Vercel plan note:** the Hobby plan allows cron jobs that run at most once per day, which both of these satisfy. For sub-daily schedules you need the Pro plan.

## Trigger manually

Once deployed you can run a report on demand:

```sh
curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://YOUR-APP.vercel.app/api/cron/daily
```

## Notes on the data

- **Contacts / companies / deals** are counted by `createdate` (created in the period).
- **Calls / emails / meetings / notes / tasks** are counted by `hs_timestamp` (the activity time).
- Records with no owner are summarised as "unassigned" in a footnote, not shown as a rep.
- If a single object type has more than ~10,000 records in the window, the count is capped and a warning is added to the message. Raise `HUBSPOT_MAX_PAGES` if you ever hit that.
- HubSpot also has an optional dedicated **Leads** object. This report treats company creation as the lead proxy; if you use the Leads object and want it counted separately, add a metric in `lib/report.js`.
