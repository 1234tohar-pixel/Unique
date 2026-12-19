# Unique Visitor Counter

A small English-language website that counts each browser once using a signed, first-party cookie, stores visitor IDs in SQLite, and provides a password-protected dashboard.

## What it does

- Share `/visit` as your tracking link.
- A first-time browser receives a random, signed cookie and is added to the database.
- Repeat visits from that browser are not counted again while the cookie remains.
- The visitor is redirected to `TARGET_URL`.
- `/admin` shows total unique visitors and new visitors today (UTC).

## Run locally

1. Install Node.js 20 or newer.
2. Unzip this project and open a terminal in its folder.
3. Copy `.env.example` to `.env`.
4. Edit `.env`:
   - Set `TARGET_URL` to the page visitors should reach after clicking.
   - Set `COOKIE_SECRET` to a long random secret (32+ characters).
   - Set `ADMIN_PASSWORD` to a private password.
   - Keep `COOKIE_SECURE=false` for local testing.
5. Run:

   ```bash
   npm install
   npm start
   ```

6. Open `http://localhost:3000`.
   - Share link: `http://localhost:3000/visit`
   - Admin dashboard: `http://localhost:3000/admin`

## Deploy online

Deploy the folder to a Node.js hosting provider that supports persistent disk storage. Set the environment variables from `.env` in the hosting dashboard. Set `COOKIE_SECURE=true` when using HTTPS. Make sure the SQLite file `visitors.sqlite` is stored on persistent storage; otherwise counts may be lost when the host restarts or redeploys.

## Important limitations

This counts browser installations, not verified human identities. If someone clears cookies, uses private browsing, changes browser/device, or blocks cookies, they may be counted again. People sharing one browser may be counted once. The cookie lasts one year. The daily statistic uses UTC.

Add a privacy notice appropriate to your audience and comply with applicable cookie/privacy laws. Do not use this as a security, voting, or payment identity system.
