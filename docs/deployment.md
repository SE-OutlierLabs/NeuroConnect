# Deploying NeuroConnect

This puts the whole app online for free, so it can be tried from any phone, with real emails for the
6-digit codes.

**One service runs everything.** In production the Express server also serves the built website
(`client/dist`), so the site and the API share one address. That means no CORS settings and no
cross-site cookie problems (phones are strict about those).

| Part | Where | Cost |
|---|---|---|
| Website and API | [Render](https://render.com) free web service | free |
| Database | [Neon](https://neon.com) free PostgreSQL | free |
| Emails | [Brevo](https://www.brevo.com) SMTP relay (300 emails a day) | free |

## Know the limits of the free plans

- **The site sleeps** after 15 minutes without visitors. The first visit afterwards takes about a minute
  to wake it. Open the site a minute before a demo.
- **Uploaded files are lost** when the service restarts or redeploys (free services have no permanent disk).
  Mentor verification documents uploaded on the live site do not last.
- **The database may pause** after 5 idle minutes and wake on the next request (a moment of delay).
- **Render's free tier blocks the usual mail ports** (25, 465 and 587). Gmail's SMTP only uses those, so it
  will not work there. Brevo also accepts port **2525**, which is not blocked.
- **Never commit secrets.** Database addresses, the session secret and the Brevo key go only into Render's
  settings (and your own terminal for the seed step). `.env` files are ignored by Git.

## 1. Database (Neon)

1. Sign up at neon.com and create a project (any name, the region closest to you).
2. Open **Connect** and copy the connection string. Use the **direct** one (not "pooled"): migrations
   need it. It looks like `postgresql://USER:PASSWORD@HOST/neondb?sslmode=require`.
3. Keep it private. You will paste it into Render (step 3) and, once, into your terminal (step 4).

## 2. Email (Brevo)

1. Sign up at brevo.com (free plan).
2. Add and **verify a sender email address** (Brevo sends you a link). This is the address emails come from.
3. Go to **SMTP & API**, open the **SMTP** tab and create an **SMTP key**. Copy the key and the
   **SMTP login** shown on that page. The key is not your account password.
4. You will use: host `smtp-relay.brevo.com`, port `2525`, the login, the key, and your verified sender.

## 3. The website and API (Render)

1. Sign up at render.com with your GitHub account and allow access to the NeuroConnect repository.
2. **New → Web Service**, pick the repository and the `main` branch, instance type **Free**.
3. Fill in:

| Setting | Value |
|---|---|
| Root directory | leave empty |
| Build command | `cd client && npm ci --include=dev && npm run build && cd ../server && npm ci --include=dev && npx prisma generate && npm run build` |
| Start command | `cd server && npx prisma migrate deploy && node dist/index.js` |
| Health check path | `/api/health` |

`--include=dev` matters: `NODE_ENV=production` normally skips the build tools (TypeScript, Prisma), and
the build needs them. The start command also applies any new database migrations on every start.

4. Add these **environment variables** (Render's *Environment* tab):

| Name | Value |
|---|---|
| `NODE_VERSION` | `22` |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | the Neon connection string from step 1 |
| `SESSION_SECRET` | a long random text, for example the output of `openssl rand -hex 32` |
| `CLIENT_URL` | the address Render gives your service, for example `https://neuroconnect.onrender.com` (set it after the first deploy, then redeploy) |
| `SMTP_HOST` | `smtp-relay.brevo.com` |
| `SMTP_PORT` | `2525` |
| `SMTP_USER` | the SMTP login from step 2 |
| `SMTP_PASS` | the SMTP key from step 2 |
| `EMAIL_FROM` | the verified sender address from step 2 |

`PORT` is set by Render itself. Leave `COOKIE_SAMESITE` and `TRUST_PROXY` out: the defaults are right when
one service serves everything behind Render's proxy.

5. Click **Create Web Service** and wait for the build. When the log says the API is running, open
   `https://YOUR-SERVICE.onrender.com/api/health`: it should show `{"status":"ok","database":"connected"}`.

## 4. Fill the database with the demo accounts (once)

The deployed database starts empty (the migrations create the tables). Add the demo data once from your
own computer, in the `server` folder, pointing at Neon for this one command.

Linux, macOS or WSL:

```bash
cd server
DATABASE_URL='PASTE-THE-NEON-STRING' npm run db:seed
```

Windows PowerShell:

```powershell
cd server
$env:DATABASE_URL = 'PASTE-THE-NEON-STRING'
npm run db:seed
Remove-Item Env:DATABASE_URL
```

This creates the admin, moderator, mentors and mentee, plus a demo chat and report. **All demo accounts share
one published password** (see `server/prisma/seed.ts`), so anyone can log in to them on the live site. That is
fine for coursework; do not put real personal data in them. Running the seed twice is safe.

## 5. Check it works (from your phone)

- [ ] Register with a real email address: the 6-digit code arrives, and you can log in.
- [ ] Forgot password sends a real email, and the reset works.
- [ ] `/api/health` shows `"database":"connected"`.
- [ ] Log in, refresh the page: you are still logged in.
- [ ] Open a deep link such as `/search` and refresh: the page loads (not an error).

## Updating the live site

Merging into `main` redeploys automatically. Changing an environment variable restarts the service. New
database migrations are applied by the start command.

## Troubleshooting

| What you see | Likely cause |
|---|---|
| The first page takes a minute | The free service was asleep. Wait, or open the site before a demo |
| Registering says the code could not be sent | The Brevo settings are wrong, the sender is not verified, or the mail port is blocked. Check the Render logs for `[mailer] Failed to send OTP email` |
| Build fails with `tsc: not found` or `prisma: not found` | The build command is missing `--include=dev` |
| Login works but you are logged out on refresh | `NODE_ENV` is not `production`, or `CLIENT_URL` is wrong, or the site is opened over plain `http://` |
| `/api/health` says the database is disconnected | The `DATABASE_URL` is wrong or missing `?sslmode=require` |
| Too many requests when signing up repeatedly | The limit is 20 sign-up or code requests per 15 minutes (`AUTH_RATE_LIMIT_MAX`) |

## Running the browser tests

The browser tests read each code from the **server's log**, and a production server never prints codes
(it emails them). So the OTP-dependent tests cannot run against the live site. Run the full suite against a
local copy of the final `main` instead (the helpers in `qa-tests/tests/helpers.ts` explain how), with
`AUTH_RATE_LIMIT_MAX=1000` set on that local server. To try the live site, test only what does not need a code,
by hand.
