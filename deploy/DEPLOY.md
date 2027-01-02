# Putting SmartPrint on a server

One Ubuntu 24.04 server (x86/64, 8 GB RAM, 50 GB disk, ports 80 and 443 open)
runs everything: website, server, database, photo AI and HTTPS. The steps for
Google Cloud, in Banglish and click by click, are in `SERVER-GUIDE.md` in the
project folder.

> Every push that touches this folder runs the whole setup on an empty Ubuntu
> machine: see `.github/workflows/server-setup.yml`.

## Start

`node local/make-server-package.mjs` on the PC packs the committed code of the
three repositories into `smartprint-server.tar.gz`. Upload it, then:

```bash
tar xzf smartprint-server.tar.gz
sudo bash smartprint/Printer-backend/deploy/smartprint.sh setup
```

It asks for the address (a free DuckDNS name is enough), a support phone and
email, and the first admin's password; every other secret is made there and
stays in `/opt/smartprint/app/Printer-backend/deploy/.env`. Running it again
continues where it stopped.

| Afterwards | |
|---|---|
| `smartprint check` | Is every part well? |
| `smartprint backup` | One file with the database and the uploads |
| `smartprint restore FILE` | Put it back, here or on a new server |
| `smartprint update FILE` | New package: backup, build, start |
| `smartprint admin` | Another admin, or a new password |
| `smartprint logs backend` | What a part says |

Customers, admins, shop PCs and payment companies use one address. The
Caddyfile sends `/api`, `/v1`, `/socket.io` and `/health` to the server and the
rest to the website.

## Adding a shop

Admin panel, **দোকান / মেশিন**, **নতুন দোকান**. The next window shows the server
address, website address and secret: type them into the shop PC's first setup.
The secret is shown once. To change an exposed one, open the shop and press
**নতুন সিক্রেট বানান**; the PC stops printing until the new one is typed in.

## Moving the old Neon database

Only if the old shops and orders are wanted. Change the old passwords first.

```bash
pg_dump -Fc "$NEON_URL" > database.dump && mkdir -p empty
tar -C empty -cf uploads.tar . && tar -cf old.tar database.dump uploads.tar
smartprint restore old.tar          # also brings the tables up to date
```

Then give the built-in CVs their photo place (a report first, then the change;
CVs edited by an admin are left alone, and a backup file is written):

```bash
cd /opt/smartprint/app/Printer-backend/deploy
sudo docker compose run --rm migrate node scripts/update-cv-templates.mjs
sudo docker compose run --rm -v "$PWD:/out" migrate node scripts/update-cv-templates.mjs --write --backup /out/cv-templates.backup.json
```

## Payment companies

Fill in their keys in `.env`, then `smartprint start`.

| | Address to give them |
|---|---|
| SSLCommerz IPN | `https://ADDRESS/v1/payments/sslcommerz/ipn` |
| bKash callback | `https://ADDRESS/v1/payments/bkash/callback` |

Test with sandbox keys: one paid, one cancelled, and one where you close the
browser right after paying (the server finds it within about five minutes). Then
set `..._IS_LIVE=true`, pay ৳10 yourself, and refund it.

## Backups

The database is saved every night at 02:00 (Dhaka) inside the server and kept
30 days. That does not help when the server itself is lost: take a
`smartprint backup` every week and keep the file somewhere else. It holds
customers' files and phone numbers.

## Good to know

- Point a free uptime checker at `https://ADDRESS/health`; it fails when the
  database is unreachable.
- Run one `backend` only: it holds the live connection to every shop PC.
- The photo AI may use 4.5 GB. With 16 GB of memory, `AI_MEMORY=9g` in `.env`
  lets it use its larger model for difficult photos.
