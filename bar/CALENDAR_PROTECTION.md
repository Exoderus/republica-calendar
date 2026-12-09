# Calendar production protection — mandatory
Approved requirement: never disrupt Calendar; backup before any change touching Calendar or shared components.
- Bar work stays on feature/bar-management-foundation, in bar/ and the independent republica-bar Supabase project. Do not merge or deploy to main as part of Bar development.
- Before modifying Calendar, root routing, shared authentication, config, service worker, deployment workflows or shared backend: identify deployed revision, capture private backups of code, Sheets data, Apps Script source/settings/deployment metadata, and relevant Drive documents and permissions. Never commit business data, credentials or backups to a public repository.
- Verify backup completeness and test restoration in an isolated environment; record recovery steps and obtain owner approval before rollout.
- Run Calendar regression checks (login, permissions, calendar CRUD, event documents, notifications, shifts, mobile/PWA and old links). Roll back on failure.
- Keep production deployment untouched until these gates pass. Git revision alone is not a full data backup.
