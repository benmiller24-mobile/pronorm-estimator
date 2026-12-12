# Pronorm Dealer Estimator

Kitchen cabinet estimator for Pronorm dealers. React + Vite, Supabase for sign-in and saved orders, Netlify for hosting.

## What it does

- Prices an order from Pronorm's own price book for the sales year: ProLine, Y-line, X-line and Living
- Ten price groups (PG 0 to PG 8 and PG 10); panels, visible sides and similar parts by material
- Variable-size material per m², with the book's minimum calculation area
- Special constructions (X-.. codes), including the ones priced by the unit's price group
- Rooms, notes, dealer cost with a conversion factor, PDF order

## Prices are not in this repository

This repository is public. Pronorm list prices are not. **Never commit price data**: `npm test` fails if a
price table is found in the sources or in the built app.

Each Pronorm sales year has one price-book file. The app fetches it after sign-in from private storage
(Supabase bucket `pricebook`); nothing about prices is in the code or in the browser before sign-in.

- A book applies to orders entered from 1 January to 31 December of its year. A new order uses the book that
  applies today; an order keeps the year it was priced with and says so when that year is over.
- Pronorm USA quotes from the 2027 book on: `FIRST_PRICE_YEAR` in `src/pricebook.js` leaves earlier books out,
  even while their files are in the store. Before 1 January 2027 the app says that these are 2027 prices.
- A price is used only under the column the book prints it in. Where the book prints no price for a price group
  or material, the item is "not available" there. It is never 0 and never the neighbouring column. (Y-line
  units have no price group 5.)
- A line without a reliable price is marked, and the order and its PDF say the total is incomplete.

### Building a price book

The yearly item lists are read off Pronorm's spec books by position on the page, with the price-book reader of
the `pronorm-usa` repository (`scripts/build-pricebook.py` there; its output is not committed either).

```bash
python3 tools/build_pricebook.py --year 2027 \
    --lists ../pronorm-usa/data/pricebook/2027 \
    --previous ../est-data/2026.json \
    --out ../est-data/2027.json
```

The tool reads its own output back and compares every price with the list, column for column. It also marks
rows to confirm with Pronorm: rows whose column heading changed from one year's book to the next, and rows
whose prices only fit last year's when read one column over.

### Publishing a price book

Upload the file to the `pricebook` bucket in the Supabase dashboard (Storage > pricebook > Upload), named
`<year>-<first 8 hex digits of its sha256>.json`, for example `2027-70cdc34c.json`. The app uses the newest
upload of each year. Files cannot be changed or deleted through the API, and only signed-in people with an
Estimator profile can read them.

## Access

A sign-up alone gives no access. An administrator creates each person in **Estimator Users** in the dealer
portal (or the admin panel here), which writes the person's profile. See `supabase-setup.sql`.

## Development

```bash
npm install
npm run dev      # needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env
npm test         # pricing rules; with PRICEBOOK_DIR set (default ../est-data) also the real books
npm run build
```

Configured for Netlify deployment via `netlify.toml`.
