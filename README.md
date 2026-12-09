# Prospect Finder

A self-hosted tool to find local businesses that need a website, and to contact them.

Pick an activity and an area (France, with finer zones for Corsica), and Prospect Finder pulls businesses from OpenStreetMap, checks whether each one has a website, looks for a phone number or email, and helps you reach out with a ready-to-send SMS. Results can be exported to CSV.

## Features

- Search by activity, region or zone, and radius, using OpenStreetMap (Overpass + Nominatim) and optionally Google Places
- Website status detection (none, outdated, present) to qualify prospects
- Email and phone discovery
- SMS composer with an auto-generated message and a message counter
- "Interested" list and per-prospect status tracking, synced to Supabase
- Web push notifications (VAPID) for follow-up reminders
- Password-gated access with two separate workspaces
- CSV export, installable as a PWA

## Stack

TanStack Start, React, TypeScript, Tailwind CSS, shadcn/ui, Supabase, Drizzle.

## Getting started

```sh
git clone https://github.com/<your-user>/prospect-finder.git
cd prospect-finder
cp .env.example .env        # fill in your own values
bun install                 # or npm install
bun run dev                 # or npm run dev
```

Apply the SQL files in `supabase/migrations/` to your own Supabase project first.

**Access gate:** if `SITE_PASSWORD` (and `SITE_PASSWORD_ARIAL`) are left empty, the app is open with no login, which is fine for local use. Set a password before putting it on a public URL; then `SESSION_SECRET` (32+ random characters) is required.

## Overpass (OpenStreetMap) servers

Searches use public Overpass servers, which are shared, rate-limited and sometimes down or ban heavy users. Several mirrors are tried automatically. For reliable use, run your own instance and set `OVERPASS_URL` (comma-separated list, tried first).

## Notes

Prospect data comes from public OpenStreetMap listings. Respect local rules on commercial prospecting (GDPR, opt-out, etc.) when contacting businesses.

## License

MIT
