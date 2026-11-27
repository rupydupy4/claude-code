# Putting ShopScout online

At home ShopScout runs on your PC. Online it runs on a hosting service, gets a secure `https://` address,
works on any phone anywhere, and phone notifications start working.

## What you need

- **A host that runs Docker containers with a persistent disk.** ShopScout keeps settings, accounts and logs
  in one folder (`/data`), which must survive restarts. It also runs a background browser, so give it at
  least **1 GB of memory** (2 GB is comfortable).
  Typical choices: Render, Railway, Fly.io, or a small VPS (Hetzner, DigitalOcean). Expect roughly
  £5–£15 a month.
- **Optionally your own domain** (e.g. shopscout.co.uk, about £10 a year). Hosts give you a free address too.

## Steps (any Docker host)

1. Create a new web service from this repository's `shopscout` folder; the host finds the `Dockerfile`.
2. Add a persistent disk mounted at **`/data`** (1 GB is plenty to start).
3. Set environment variables (see `.env.example`). The important ones:
   - `ADMIN_PASSWORD`: your admin password (or read `data/ADMIN-PASSWORD.txt` on the disk after the first start)
   - `VAPID_SUBJECT`: `mailto:` plus your contact email, for phone notifications
   - `TRUST_PROXY=1` (already set in the Dockerfile)
4. Health check path: **`/healthz`**.
5. Deploy. Open `https://your-address/admin`, sign in, and choose a new password.
6. Fill in your name and contact email on the **Privacy** and **Terms** pages (`public/privacy.html`,
   `public/terms.html`, the highlighted parts) before telling people about it.

## Moving your current data across (optional)

Copy these from `ShopScout\data` on your PC to the host's `/data` disk to keep your settings:
`settings.json` (shops switched off/added, affiliate links), `admin.json` (admin password),
`users.json`, `searches.jsonl`, `clicks.jsonl`, `feeds/`.

## Checks after going online

- `https://your-address/healthz` shows `{"ok":true,...}`
- A search returns results (the 6 browser shops take a few seconds longer on the first search)
- Sign up, save a search, and turn on notifications on your phone (on iPhone: add to Home Screen first,
  then open ShopScout from the Home Screen icon and turn them on there)
- Admin → Overview shows the daily shop check

## Notes

- Some shops show different prices or block visitors depending on the server's country. A UK-based server
  region gives the most accurate results.
- Searches are limited per person (`SEARCH_LIMIT`, default 30 per 10 minutes) so nobody can overload the
  shops through ShopScout.
- Email alerts aren't built in, because they need an email-sending service (e.g. Postmark, Resend). Alerts
  appear in each person's account and as phone notifications.
