# Republica | Bar

Independent application for the Bar and Cinema Concessions profit center. See [Calendar protection](CALENDAR_PROTECTION.md) before touching shared components.

## Build and verification

Run `npm ci`, then `npm test`. The tests use an isolated PostgreSQL instance and generated test fixtures. They do not connect to the live project.

Use `BAR_SUPABASE_URL` and `BAR_SUPABASE_PUBLISHABLE_KEY` with `npm run build`. The contents of `dist/` deploy to a dedicated HTTPS origin. The public browser configuration needs only the publishable key. Store no commercial data, credentials, exports or originals in Git.

## Initialize an independent environment

1. Apply `db/` in order to the Bar project. The existing project already has the foundation migrations through 016. Keep `bar_private` out of the Data API. The browser only calls `bar_read` and `bar_write`.
2. Configure Google OAuth in **Bar's own** Supabase Auth project. Use a dedicated Google web client with the Supabase Auth callback as an authorized Google redirect. Set the exact Bar origin as the Bar Supabase Site URL and allow the same exact URL as a redirect. Disable unused providers including password, and anonymous sign-ins. Keep user creation enabled for first Google sign-in.
3. Add each approved exact Google account privately in `bar_private.members` as inactive, with `google_invited=true`, no subject and its authorized role. On opening the app, the first verified Google sign-in claims the invitation. Existing entries are authorized only when both the verified identity's subject and email match. Revoke a person by clearing `active` and `google_invited`. Roles are `admin`, `finance`, and `operations`; operations cannot read financial views or approve financial postings.
4. Deploy `edge/bar-invoice-ai/index.ts` as `bar-invoice-ai` with JWT verification. Configure `BAR_APP_ORIGIN` for another host. Invoice extraction is optional and requires a separately approved cost/processing setup and a private `BAR_OPENAI_API_KEY` secret in Supabase. It prepares editable fields. Finance must reconcile and validate before a receipt can use them.
5. Starting stock needs a confirmed physical opening count. Verify draft recipe quantities against the approved recipe before publishing. POS accepts consolidated daily-product CSV exports with ISO business dates, mapped columns, reconciliation and explicit classification. A cash reserve reflects a dated recorded balance and a manually entered target.

For a backend access rollback, revoke authenticated execute on `public.bar_read(text,uuid,date)` and `public.bar_write(text,jsonb)`, then roll the dedicated web deployment back. This preserves operational data and the audit log.
