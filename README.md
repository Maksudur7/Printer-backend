# SmartPrint server

NestJS + Prisma (PostgreSQL). Takes orders from customers' phones, takes or
records payment, and sends the job to the shop's own PC, which prints it.

| Part | Repository |
|---|---|
| Customer and admin website | `printer-frontend` |
| Shop PC software | `agent-software-` |
| Photo AI | `image-edit-ai-` |

## Run it on your PC

From the folder holding all four repositories, `START-LOCAL.bat` starts the
whole product. By hand:

```bash
cp .env.example .env              # DATABASE_URL and JWT_SECRET at least
npm install
npx prisma migrate deploy
npm run templates:generate && npm run templates:seed
npm run admin:create -- you@example.com "Your name"
npm run start:dev
```

`npm run admin:create` is also the way back in for a locked-out super admin.

## Check it

```bash
npx tsc --noEmit
npm test
```

## Put it online

See [deploy/DEPLOY.md](deploy/DEPLOY.md). Every setting is explained in
[.env.example](.env.example).

## Where things are

| Path in `src/v1/modules` | What it does |
|---|---|
| `order`, `photo-studio`, `template-studio`, `design-studio`, `document-studio` | The five ways to order |
| `payments` | Cash, bKash, SSLCommerz, refunds, recheck of unfinished payments |
| `print-gateway` | The live connection to shop PCs (`/kiosk`) |
| `reports` | Day end, shop accounts, statistics |
| `issues`, `shop-leads` | Customer problems; shops asking to join |
| `maintenance` | Backup, restore, deleting old files |
