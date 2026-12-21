# Employee ID and Participation Reports — Design

## Intent

Let participants optionally submit a self-reported Employee ID and let authenticated Admins review participation data and export filtered detailed or grouped CSV reports. Employee ID is reporting metadata only; it never identifies an owner or grants access.

## Boundaries

- Keep the existing guest cookie, ownership, privacy projection and release schema shape; add one optional string field to new release documents, with no migration.
- Keep the shared Krathong/Lantern creator and existing Admin console. Do not add dependencies, login flows, charts, or unrelated changes.
- Do not expose Employee ID in public/guest/detail/lookup/realtime/avatar/Souvenir data. Only dedicated authenticated participation report endpoints may return it.
- Include Private and Anonymous releases only in Admin reports. Never include wish text, lookup codes, tokens, raw avatar data, filesystem paths, or IP addresses.

## Approaches

1. **Native Mongo queries and aggregation (selected):** filter, sort, paginate, summarize and group within MongoDB; stream cursor results to CSV. This meets the server-side and bounded-export requirements and uses the existing database connection.
2. Load all releases with `db.findAll` and filter/group in Node: smaller initial patch, but violates the explicit pagination/scale constraint and makes exports unbounded.
3. Add a report collection or analytics service: could improve larger-scale reporting later, but needs migration/maintenance and duplicates data for a V1 report.

## Data and privacy decisions

- Trim Employee ID, preserve it as a string (including leading zeros), permit printable Unicode and punctuation, reject control characters, and cap at 50 characters. Empty input becomes absent.
- Persist it on the Release document. Existing releases remain valid. Existing guest projection functions remain allowlists and do not add this field; report routes construct their own allowlisted Admin rows.
- Scope reports to the active festival. Default date range is its start date through today in Asia/Bangkok. Date-only bounds become Bangkok midnight and an exclusive next-day upper bound.
- Keep guest identity grouping separate from Employee ID grouping. A group by Employee ID excludes missing IDs and may contain multiple guest references; no ownership is merged.
- Produce safe stable guest references using an HMAC of the internal guest ID with the existing Admin secret. CSV uses UTF-8 BOM, RFC-style quoting, apostrophe text-prefixing for Employee IDs, formula-prefix neutralization, Bangkok timestamps and cursor streaming.
- Test/demo filtering is exposed only when existing run-tag metadata (`testRunId`) is present.

## UI

Add the optional field below the nickname. Add a Participation Report section in the existing authenticated Admin workspace with filtered summary cards, detailed and grouped tabs, pagination and two CSV download actions. Use existing responsive styles and show loading, empty and error states.
