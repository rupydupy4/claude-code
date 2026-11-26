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
