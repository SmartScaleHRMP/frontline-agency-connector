# Frontline Agency Standard, version 1

Frontline talks to every agency in one way: by calling the agency's own MCP server, which follows this standard.
What sits behind that server (a Google Sheet, Notion, Airtable, an ATS, a database) is the agency's business.
The agency owns the server and the key, decides which fields leave its system, and can switch Frontline off at any time.

Agencies can write their own server or use the **Frontline Connector Kit**, which implements this standard for common tools.
Frontline can also host the Kit for an agency ("managed"); it then behaves exactly like a self-hosted server.

## Transport

- MCP over HTTP, stateless JSON-RPC 2.0. Frontline sends `POST` with a `tools/call` request and expects JSON back
  (`result.structuredContent`, or JSON text in `result.content[0].text`).
- Headers sent by Frontline:
  - `Authorization: Bearer <key>` — a key the agency issues and gives to Frontline. Reject every call without it.
    Rotating or deleting the key cuts Frontline off immediately.
  - `X-Frontline-Agency: <agency id>` and `X-Frontline-Standard: 1`.
- Every call must answer within **5 seconds**; slower agencies are skipped for that search.
- The server must also answer `initialize` and `tools/list` like any MCP server.

## Tools

### `describe`

No arguments. Returns:

```json
{ "standard": 1, "name": "Northlight Tech Search", "candidates": 42, "updated_at": "2026-12-14T09:00:00Z",
  "problems": [ { "id": "NL-7", "row": 9, "role_title": "Data Engineer", "problems": ["summary contains contact details"] } ] }
```

`problems` is optional and only shown to the agency itself on its Frontline dashboard.

### `search_candidates`

Arguments (all optional): `role`, `skills[]`, `seniority`, `location`, `max_salary_eur`, `availability`, `limit` (default 50, max 200).

Returns `{ "candidates": [Profile, …] }`. Frontline ranks the results itself, so a loose match (or every candidate) is fine.

**Profile** — the only fields a company sees before showing interest:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | The agency's own stable id. Never shown to companies. |
| `role_title` | string | Required |
| `seniority` | `junior` \| `mid` \| `senior` \| `lead` \| `executive` | |
| `skills` | string[] | |
| `location` | string | City or region |
| `remote_ok` | boolean | |
| `availability` | `immediately` \| `1 month` \| `3 months` | |
| `salary_min_eur`, `salary_max_eur` | number \| null | Annual gross |
| `years_experience` | number | |
| `summary` | string | 2–3 sentences, anonymised |
| `work_preference` | string, optional | On-site, hybrid and relocation limits, e.g. "Hybrid in Munich, 2 office days; not open to relocation". Shown to companies before they accept the fee terms; without it they see "not stated". In a sheet, a column named Work preference or Work setup. |
| `person_key` | string, optional | SHA-256 hex of the lower-cased email. Lets Frontline show a person once when two agencies list them. |

Profiles must never contain names, email addresses, phone numbers, URLs or employer names.

### `get_candidate`

Arguments: `id`, `level`. Each level returns the Profile plus exactly the fields of that level — never more.

| `level` | Adds | When Frontline asks |
| --- | --- | --- |
| `profile` | `agency_assessment` (string), `consented` (boolean, default true) | Company opens or shows interest in a candidate |
| `checks` | `recent_employers` (string[], last two employers) | Before interest and intro, to hide candidates from their own recent employers. Never shown to anyone. |
| `notes` | `recruiter_notes`, `cv_text` (strings) | A company asks a question. Used only to answer it; never shown verbatim. |
| `identity` | `full_name`, `email`, `linkedin_url` | Only when a company confirms an intro. Shown to that company. |

Return `null` (or an error) when the candidate no longer exists or must not be shown. `consented: false` hides a candidate.

### `notify_event`

Arguments: `event` (`intro` \| `hire`), `intro_ref`, `candidate_id`, `role_title`, `fee_protection_until`, and for hires `hired_on`.
Returns anything; Frontline only records success or failure.

Events never say which company is involved. Role titles are cleaned of company names before they are sent.

## What Frontline guarantees

- Frontline stores no profiles, notes or identities. It keeps refs, the activity log and `person_key`.
- Companies never see which agency represents a candidate; agencies never see which company is interested.
- Notes are only used to answer questions; identity only reaches the company that confirmed an intro.

## Conformance check

Before an agency goes live, and whenever the agency or an operator presses **Test connection**, Frontline checks:

1. `describe` answers with `standard: 1` within 5 seconds and the key is required (a call without it is rejected).
2. `search_candidates` returns a list; every profile has `id` and `role_title`.
3. No profile, and no `get_candidate` answer at level `profile`, contains names, emails, phone numbers, URLs,
   `recent_employers`, `recruiter_notes` or identity fields.
4. `get_candidate` at level `profile` answers for an id from the search, and level `identity` returns an email or LinkedIn URL.

Only agencies that pass are searched.
