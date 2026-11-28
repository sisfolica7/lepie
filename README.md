# Lepie Finance

Cashier, sales and cash tracking for Lepie Teh Tarik Melaka. Phase 1 (MVP) of the plan.

## What it does

| Screen | Who | What |
| --- | --- | --- |
| Cashier | everyone | Tap items into an order, pick channel (dine-in, takeaway, GrabFood, GoFood) and payment (cash, QRIS, transfer). Uses the in-store or Grab price per channel and works out PBJT. Shows change for cash. |
| Cash close | everyone | Opening cash + cash sales − expenses paid from the drawer = expected cash, compared with the counted cash. Cashiers can close today only, once. |
| Expenses | everyone | Log spending by category and where it was paid from. Cashiers add today's only. |
| GoFood | everyone | Type the day's GoFood total, commission and payout from GoBiz. |
| GrabFood | owner | Upload the GrabMerchant report (.xlsx). Re-uploading the same days is safe (deduped by transaction id). Shows commission, fees and payouts per day. |
| Reports | owner | Daily summary, sales by channel per day, by item, profit and loss, PBJT. CSV download. |
| Settings | owner | PBJT rate and rules, commission estimates, menu and prices, logins with PINs. |

### How online sales are counted

- GrabFood: for a day with an imported Grab report, money comes from the report (exact fees and payout). Before the report is imported, orders tapped on the cashier screen are used with the commission estimated from Settings. The Grab report has no item detail, so item reports need the cashier to tap the Grab order in too.
- GoFood: the daily total wins over cashier-screen orders for that day.

All money is whole rupiah. Dates are Jakarta time.

## Run it

Needs Node 20+ and a Postgres database (Supabase works).

```bash
npm install
cp .env.example .env.local     # fill in DATABASE_URL and SESSION_SECRET
OWNER_NAME=Key OWNER_PIN=123456 npm run db:setup
npm run dev
```

`db:setup` creates the tables, loads a placeholder menu (only into an empty menu) and creates the first owner login. It is safe to run again.

## Deploy (Supabase + Vercel)

1. Create a Supabase project. Copy the connection string from Project Settings > Database (transaction pooler, port 6543).
2. Run `npm run db:setup` once with that `DATABASE_URL`.
3. Import the repo in Vercel, set `DATABASE_URL` and `SESSION_SECRET` (`openssl rand -hex 32`), deploy.

## Tests

```bash
npm test          # tax maths, date parsing, Grab report reader
npm run typecheck
```

## Not in this phase

Receipt photos on expenses, receipt printing, stock and recipes (phase 2), double-entry books (phase 3), GoBiz file import (waiting for a sample export).
