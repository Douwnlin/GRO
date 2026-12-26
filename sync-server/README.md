# GRO sync server

Keeps GRO the same on your phone and computer. It stores one **encrypted** copy of your data. GRO encrypts on your
device with a key made from your sync passphrase, so the server (and Cloudflare, or whoever hosts it) cannot read it.
The server never receives your passphrase.

## Option 1: Cloudflare (free, always on)

You need Node.js (nodejs.org, LTS) and a free Cloudflare account. In PowerShell, inside this folder:

```
npm install
npx wrangler login
npx wrangler deploy
```

`wrangler login` opens your browser: log in and click Allow. `deploy` prints an address such as
`https://gro-sync.YOURNAME.workers.dev`. Put that address into GRO under Settings > Sync.

## Option 2: Docker on your own machine

```
docker compose up -d --build
```

Phones need https. Edit `docker-compose.yml` (replace `sync.example.com` with your domain) so Caddy gets a certificate,
or put a tunnel (Cloudflare Tunnel, Tailscale Funnel) in front of port 8787. Data lives in the `gro-data` volume:
back it up like any other file. Without Docker: `node node-server.js` (Node 18+, port 8787, `DATA_DIR`, `PORT` env vars).

## In GRO (every device)

Settings > Sync: enter the same server address and the same sync passphrase (12+ characters, only you know it).
If you forget it, the server copy cannot be read. Your devices keep working offline and sync when they are online.
If two devices changed things at the same time, GRO asks which version to keep.

## What is and is not synced

Synced: tasks, notes, calendar, Track, Money, settings. Not synced: API keys of connectors (they stay on each device),
the lock passphrase, window layout.

## Limits

One account per passphrase, up to 8 MB of data. The server checks a hash of a sign-in token, so only someone who knows the
passphrase can read or replace the copy. Use a long passphrase.

The first account claims the server: after that it takes no new accounts, so strangers cannot use it. Changing your
passphrase with "lost device" still works. To add another account (a second user, or a new passphrase after deleting the
server copy), add the secret `ALLOW_NEW` with the value `yes` (Cloudflare: the `gro-sync` Worker, Settings, Variables and
Secrets; Docker: an environment variable), turn sync on in GRO, then remove it again.

## Food photos (Cloudflare only)

The Worker can read food photos and recipes with Workers AI for people who have a sync account on it. Redeploy to add it (`npx wrangler deploy` in this folder). It stops after 100 requests a day. The Docker/Node server does not do this.

## Automatic deploys

With Workers Builds connected (root directory `sync-server`, deploy command `npx wrangler deploy`), every push to `main` redeploys `gro-sync`.

The build settings for `gro-sync` must use root directory `sync-server`, otherwise the web app is deployed over the sync server.

## Bank connector (optional, Cloudflare only)

Read-only access to your own bank accounts through Enable Banking (restricted production mode).

1. At enablebanking.com, register an application with redirect URL `https://<your gro-sync address>/bank/callback`, keep the downloaded `.pem` key, and link your own accounts to the application.
2. In Cloudflare, open the `gro-sync` Worker, Settings, Variables and Secrets, and add three **secrets**: `EB_APP_ID` (the application id), `EB_KEY` (the whole `.pem` file) and `BANK_TOKEN` (a password you make up, at least 20 characters).
3. In GRO: Money, Accounts, Connect bank, and enter that password.
