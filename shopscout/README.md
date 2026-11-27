# ShopScout

Type what you want to buy in plain English, for example:

> I'd like a pair of black trousers, size 38 waist, from an English shop, no more than £50

ShopScout reads 22 UK shops' own websites live and shows matching products with a photo, price,
whether your size is in stock, and a button straight to that product in the shop.

## Run it

Needs [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm start
```

Then open http://localhost:8797 (or double-click `start.bat` on Windows).

Six shops are read through a background browser. ShopScout uses the Microsoft Edge that comes with Windows
(set `SHOPSCOUT_BROWSER=chrome` to use Google Chrome instead, or `SHOPSCOUT_NO_BROWSER=1` to skip those shops).

## What shoppers can do

- Ask in their own words: item, colour, size (waist, S/M/L, dress or shoe size), budget ("under £50",
  "40 quid", "between £20 and £40"), men's or women's, and style words like linen, wide leg, sequin or
  corduroy (results must have those). Colours match the names shops use ("beige" finds stone, sand, natural).
  Items it doesn't know are searched by name ("tartan kilt").
- Filter results by shop, or to "only where my size is confirmed"; sort by best match or price.
- Save searches on their phone; when they run one again, anything new is tagged **NEW** and shown first.
- "View at shop" buttons go through `/go`, which counts the click and forwards to the product (through the
  shop's affiliate link if you've added one). It only ever forwards to that shop's own website.

- **Accounts** (`/account`): sign up with email and password; saved searches follow you to every device
  (searches saved on a phone before signing up move into the account). Download your data or delete your
  account at any time.
- **Alerts**: saved searches are re-checked every 6 hours (`ALERT_HOURS`). New products go into
  "New for you" on the account page (with a badge on the main page) and, once ShopScout is on https, as a
  phone notification.

Run `npm test` for the automated tests (27: request reading, matching, feeds, accounts, alerts, admin,
click links, security headers).

## Affiliate product feeds

Shops that block automated visits (ASOS, Next, John Lewis…) can be added from their affiliate product feed:
Admin → Add a shop → **Add a product feed**, paste the feed's download address (Awin CSV, gzip is fine).
ShopScout imports it, refreshes it daily, searches it instantly, and sets the shop's affiliate link from the
feed. Code: `lib/feeds.js`, `lib/csv.js`, `shops/feed.js`.

## Going online

See **DEPLOY.md**: a `Dockerfile` (with the background browser), `.env.example` for settings, and
step-by-step hosting notes. Also: `/healthz` for the host's health check, per-person search limits, security
headers, and `/privacy` and `/terms` pages (fill in your name and contact email in the highlighted parts).

## Admin dashboard

Open http://localhost:8797/admin. On first start ShopScout creates a random admin password and saves it in
`data/ADMIN-PASSWORD.txt`; sign in with it, then choose your own (the file is deleted when you do).

- **Overview**: searches today / this week, average results and search time, searches per day, top items,
  colours and sizes, and how many shops are working.
- **Shops**: every shop's health (working / unreliable / failing), success rate, speed and matches; switch
  shops on or off; test one shop or all of them.
- **Searches**: what people asked for, how ShopScout understood it, and how many results they got.
- **Clicks & affiliate links**: which shops people go to, and an affiliate link per shop
  (e.g. `https://www.awin1.com/cread.php?awinmid=...&awinaffid=...&ued={url}`) so clicks earn commission.
- **Add a shop**: add a shop by its search address (and product link pattern, or pick "Shopify"), try it
  first, then add it. Added shops can be deleted again.

Everything is kept in the `data/` folder (not uploaded to GitHub): `settings.json` (shops switched off /
added), `shop-health.json`, `searches.jsonl` (search words and result counts only, no personal data) and
`admin.json` (the password, stored only as a salted scrypt hash). A shop that takes longer than 20 seconds is
skipped for that search so it can't hold everyone up.

## How it works

1. **Understands the request** (`lib/parse.js`): item, colour, size (waist, S/M/L, dress size), budget,
   men's or women's.
2. **Searches each shop** (`shops/`), all at the same time, results appearing shop by shop:
   - `marks.js`: Marks & Spencer's page data, with stock for every size.
   - `generic.js`: shops that publish product data in their pages (schema.org JSON-LD or share tags):
     opens the shop's search, then the most likely product pages.
   - `shopify.js`: Shopify shops, read in the background browser using the shop's own instant search and
     product data (exact sizes and stock).
   - `browsertiles.js`: shops whose results only appear in a browser; reads the result cards.
3. **Checks each product** (`lib/match.js`, `lib/sizes.js`): right item and colour, in budget, your size in
   stock. It leaves out children's, pyjama and sports versions unless you asked for them.

Shops: Marks & Spencer, Moss, Matalan, Sports Direct, Superdry, Peacocks, House of Fraser, USC, Jack Wills,
Flannels, Barbour, Jack & Jones, Tu at Sainsbury's, Whistles, Hobbs, Phase Eight, Crew Clothing, Lyle & Scott,
Farah, T.M. Lewin, Ted Baker, Charles Tyrwhitt.

Not included: shops that refuse automated visits (ASOS, Next, H&M, Zara, John Lewis and others). ShopScout
doesn't try to get around that; the proper route for those is their affiliate product feeds.

## Developer tools

- `node test.js "<request>" [shopId]`: run a search in the terminal.
- `node tools/survey.js` / `node tools/browser-survey.js`: test whether new shops can be read.
- `node tools/pdp.js <product url>`: see what can be read from one product page.

Prices and stock come live from each shop and can change; always check the shop's page before buying.
