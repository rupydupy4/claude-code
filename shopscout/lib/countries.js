// The countries ShopScout shops in. Each search is for one country: its shops, its currency,
// and the words its shops use ("pants" in the US is "trousers" in the UK).
// Adding a country = add it here + give some shops `countries: [...]` (shops/index.js).

export const COUNTRIES = {
  GB: { name: 'United Kingdom', short: 'UK', currency: 'GBP', locale: 'en-GB', timezone: 'Europe/London' },
  US: { name: 'United States', short: 'US', currency: 'USD', locale: 'en-US', timezone: 'America/New_York' },
  CA: { name: 'Canada', short: 'Canada', currency: 'CAD', locale: 'en-CA', timezone: 'America/Toronto' },
  AU: { name: 'Australia', short: 'Australia', currency: 'AUD', locale: 'en-AU', timezone: 'Australia/Sydney' },
  NZ: { name: 'New Zealand', short: 'NZ', currency: 'NZD', locale: 'en-NZ', timezone: 'Pacific/Auckland' },
  IE: { name: 'Ireland', short: 'Ireland', currency: 'EUR', locale: 'en-IE', timezone: 'Europe/Dublin' },
};
export const DEFAULT_COUNTRY = 'GB';

export const validCountry = c => (typeof c === 'string' && Object.hasOwn(COUNTRIES, c.toUpperCase()) ? c.toUpperCase() : null);
export const currencyOf = c => COUNTRIES[validCountry(c) || DEFAULT_COUNTRY].currency;
export const countryName = c => COUNTRIES[validCountry(c) || DEFAULT_COUNTRY].name;

// A shop with no `countries` is a UK shop (all the original ones).
export const shopCountries = shop => shop.countries || [DEFAULT_COUNTRY];
export const shopSells = (shop, country) => shopCountries(shop).includes(validCountry(country) || DEFAULT_COUNTRY);

// What shops call things in each country. Only differences from UK English are listed.
// Values: what to type into the shop's search box (a list = several searches, merged).
const NORTH_AMERICA = {
  trousers: ['pants'], chinos: ['chinos'], jumper: ['sweater'], trainers: ['sneakers'], waistcoat: ['vest'],
  pyjamas: ['pajamas'], gilet: ['vest'], swimwear: ['swimwear'], 'ski trousers': ['ski pants', 'snow pants'],
  'base layer': ['base layer'], joggers: ['joggers', 'sweatpants'],
};
const OCEANIA = { trainers: ['sneakers'], 'ski trousers': ['snow pants', 'ski pants'], pyjamas: ['pyjamas'] };
export const LOCAL_TERMS = { US: NORTH_AMERICA, CA: NORTH_AMERICA, AU: OCEANIA, NZ: OCEANIA };

// Spotting a country in the request itself ("jeans from US shops", "aussie shops").
// Checked on the raw text: "US" only counts in capitals, so "find us a coat" isn't the United States.
// [country, words in any case, short forms that only count in capitals]
const SAID = [
  ['US', /\b(united states|america|american)\b/i, /\b(US|USA|U\.S\.A?\.?)\b/],
  ['CA', /\b(canada|canadian)\b/i, null],
  ['AU', /\b(australia|australian|aussie)\b/i, null],
  ['NZ', /\b(new zealand|kiwi)\b/i, /\bNZ\b/],
  ['IE', /\b(ireland|irish)\b/i, null],
  ['GB', /\b(united kingdom|british|britain|england|english|scotland|scottish|wales|welsh)\b/i, /\b(UK|U\.K\.)\b/],
];
export function countryInText(raw) {
  const s = String(raw || '');
  // "south america" / "latin america" aren't the US
  const t = s.replace(/\b(south|latin|central|north)\s+americans?\b|\b(south|latin|central|north)\s+america\b/gi, ' ');
  for (const [code, words, caps] of SAID) if (words.test(t) || (caps && caps.test(t))) return code;
  return null;
}

// Money in the shopper's currency, e.g. "$129" / "A$99.95" / "€70" / "£40".
export function formatMoney(n, country) {
  const c = COUNTRIES[validCountry(country) || DEFAULT_COUNTRY];
  return new Intl.NumberFormat(c.locale, { style: 'currency', currency: c.currency, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
}
