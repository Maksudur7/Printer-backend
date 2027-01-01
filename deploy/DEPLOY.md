# Putting SmartPrint on a server

> Not yet run on a real server: this computer has no Docker. Do it once on a
> test domain before the real one.

You need one Linux server (Ubuntu 24.04; 4 CPU, 8 GB RAM; the photo AI uses
most of it), a domain, and Docker with the compose plugin.

## 0. Before anything else

Change every password and key used before 27 December 2026: GitHub, Neon,
hosting, SMS, payment, and each shop's kiosk secret. The old ones were exposed.

## 1. Domain

Point two names at the server's address: `example.com` and `api.example.com`.

## 2. Code and settings

```bash
git clone <Printer-backend> && git clone <printer-frontend> && git clone <image-edit-ai->
cd Printer-backend/deploy
cp .env.example .env    # fill in every empty secret
```

## 3. Start

```bash
docker compose up -d --build
docker compose ps                        # all "healthy" or "running"
curl https://api.example.com/health
```

First time only:

```bash
docker compose run --rm backend node scripts/create-super-admin.mjs you@example.com "Your name"
docker compose run --rm migrate sh -c "npm run templates:generate && npm run templates:seed"
```

The template command overwrites changes made to built-in templates in the admin
panel, so do not run it again on later updates.

## 4. Moving the existing Neon database

Take a backup first. This release adds one empty column and three new tables and
changes no existing row.

- **Keep using Neon:** replace `DATABASE_URL` in `docker-compose.yml` with the
  Neon address, and remove the `db` service.
- **Move into this server:** `pg_dump -Fc "$NEON_URL" > old.dump`, start only
  `db`, then `docker compose exec -T db pg_restore -U smartprint -d smartprint --no-owner < old.dump`,
  and only then start the rest.

After the move, give the built-in CVs their photo place (a report first, then
the change; CVs edited by an admin are left alone, and a backup file is written):

```bash
docker compose run --rm migrate node scripts/update-cv-templates.mjs
docker compose run --rm -v "$PWD:/out" migrate node scripts/update-cv-templates.mjs --write --backup /out/cv-templates.backup.json
```

## 4b. Adding a shop

Admin panel, **দোকান / মেশিন**, **নতুন দোকান**. The next window shows the server
address, website address and secret: type them into the shop PC's first setup.
The secret is shown once. To change an exposed one, open the shop and press
**নতুন সিক্রেট বানান**; the PC stops printing until the new one is typed in.

## 5. Payment companies

| | Address to give them |
|---|---|
| SSLCommerz IPN | `https://api.example.com/v1/payments/sslcommerz/ipn` |
| bKash callback | `https://api.example.com/v1/payments/bkash/callback` |

Test with sandbox keys: one paid, one cancelled, and one where you close the
browser right after paying (the server finds it within about five minutes). Then
set `..._IS_LIVE=true`, pay ৳10 yourself, and refund it.

## 6. Backups

A backup is written every night at 02:00 UTC into the `backups` volume. It is
on the same server, so copy it elsewhere daily:

```bash
docker compose cp backend:/app/backups ./backups-copy
```

Practise a restore once, on a test server, before opening.

## 7. Updates

```bash
git -C ../ pull && git -C ../../printer-frontend pull && git -C ../../image-edit-ai- pull
docker compose up -d --build
```

## Watching it

Point a free uptime checker at `https://api.example.com/health`; it fails when
the database is unreachable. Run one `backend` only: it holds the live
connection to every shop PC.
