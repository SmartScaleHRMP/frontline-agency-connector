# Frontline Agency Connector

Connect your candidate database to [Frontline](https://frontline-mcp.lovable.app), where hiring companies search vetted candidates from several agencies.

**You host it, you own it.** The connector runs in your own account. Your data credentials never leave it. Frontline only receives:

- the connector's address
- a key that you create

To cut Frontline off, change or delete the key. To change what Frontline may see, change your settings here.

| What leaves your system | When |
| --- | --- |
| Anonymised profile: role, skills, seniority, location, availability, salary range, years of experience, summary | When a company searches |
| Your assessment | When a company shows interest |
| Recruiter notes and CV text | Only to answer a company's question; never shown word for word |
| Recent employers | Only to hide a candidate from their own recent employers; never shown |
| Name, email, LinkedIn | Only when a company confirms an intro |

Companies never see your agency's name. You never see which company is interested.

You can keep any field back with the `HIDE` setting.

## Where your candidates can live

| Your tool | `SOURCE_TYPE` | What you need |
| --- | --- | --- |
| Google Sheet | `google_sheets` | A Google service account that can read the sheet (shared view only) |
| Notion database | `notion` | A Notion integration, connected to the database |
| Airtable | `airtable` | A personal access token, read-only, for that one base |
| Any system that can publish JSON (custom ATS, in-house tool, Zapier/Make/n8n) | `json_feed` | A protected URL that returns your candidates |
| Postgres / MySQL-compatible database (Node or Docker only) | `postgres` | A read-only database user and one SQL query |

Columns are matched loosely, so "Role", "Title" and `role_title` all work. You can also map your own names with `COLUMNS`, e.g. `{"role_title":"Position"}`.

| Column | Required | Notes |
| --- | --- | --- |
| `id` | yes | Your own unique reference |
| `role_title` | yes | |
| `seniority` | | junior, mid, senior, lead, executive |
| `skills` | | comma-separated |
| `location`, `remote_ok` | | |
| `availability` | | immediately, 1 month, 3 months |
| `salary_min_eur`, `salary_max_eur` | | e.g. 70k |
| `years_experience` | | |
| `summary` | | No names, employers or contact details: rows that contain them are not shown |
| `agency_assessment` | | |
| `recruiter_notes`, `cv_text` | | Used only to answer questions |
| `full_name`, `email`, `linkedin_url` | email or LinkedIn | Shared only after an intro |
| `recent_employers` | | Last two employers |
| `consented` | | "no" hides the candidate |

## Option 1: Cloudflare (free, no server to look after)

1. Create a free Cloudflare account.
2. Copy this repository, or click **Deploy to Cloudflare** once it is on GitHub.
3. Set your settings in `wrangler.toml`: `KIT_NAME`, `SOURCE_TYPE` and the source settings below.
4. Add the secrets:
   - `npx wrangler secret put KIT_KEY` (a random string of at least 24 characters)
   - your data credential, e.g. `npx wrangler secret put NOTION_TOKEN`
5. Run `npx wrangler deploy` and note the address it prints.

## Option 2: Docker or Node (your own server)

```bash
docker build -t frontline-connector .
docker run -p 8787:8787 --env-file .env frontline-connector
```

Or without Docker: `npm install && npm run build && npm start`. Settings come from environment variables or a `config.json` file (see `config.example.json`).

## Settings

| Setting | For | Value |
| --- | --- | --- |
| `KIT_NAME` | all | Your agency's name, shown only to you and Frontline |
| `KIT_KEY` | all | The key you give Frontline (secret, at least 24 characters) |
| `SOURCE_TYPE` | all | `google_sheets`, `notion`, `airtable`, `json_feed` or `postgres` |
| `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_TAB` | Google Sheet | Link or id; tab name (default "Candidates") |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_KEY` | Google Sheet | From your service account's JSON key (`client_email`, `private_key`) |
| `NOTION_DATABASE_ID`, `NOTION_TOKEN` | Notion | Database link or id; integration secret |
| `AIRTABLE_BASE_ID`, `AIRTABLE_TABLE`, `AIRTABLE_TOKEN`, `AIRTABLE_VIEW` | Airtable | |
| `FEED_URL`, `FEED_TOKEN` | JSON feed | The feed returns `[{...}]` or `{"candidates":[...]}`; the token is sent as `Authorization: Bearer` |
| `DATABASE_URL`, `SQL_QUERY` | Postgres | e.g. `select * from frontline_candidates` |
| `COLUMNS` | optional | JSON mapping to your own column names |
| `HIDE` | optional | Fields never to send, comma-separated, e.g. `cv_text,salary_max_eur` |
| `EVENT_WEBHOOK` | optional | Intro and hire notices are POSTed here, e.g. to Slack via Zapier |
| `CACHE_SECONDS` | optional | How long one read is reused (default 20) |

## Check it, then connect

```bash
npx tsx scripts/check.ts https://your-connector.example.com <your KIT_KEY>
```

This runs the same check Frontline runs. If it prints **PASS**, send Frontline the address and the key, then accept the agreement in your dashboard. Your candidates become searchable.

The check also lists rows with problems, such as a missing id or contact details in a summary.

## The standard

Frontline talks to every agency the same way. [STANDARD.md](STANDARD.md) describes it. You can also write your own server that follows it instead of using this connector.

## Don't want to host it?

Frontline can run this same connector for you. Ask us. You can still revoke access at any time by un-sharing your sheet or revoking the token you gave us.
