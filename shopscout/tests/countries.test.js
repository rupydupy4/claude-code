// Shopping in more than one country: spotting the country, money in other currencies,
// local words for things, and prices only in the search country's currency.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest, withCountry, searchQueries, searchText } from '../lib/parse.js';
import { judge } from '../lib/match.js';
import { countryInText, shopSells, formatMoney, currencyOf } from '../lib/countries.js';

test('the country is only taken from the request when it names one', () => {
  assert.equal(countryInText('black jeans from US shops'), 'US');
  assert.equal(countryInText('hoodie in the USA under $80'), 'US');
  assert.equal(countryInText('find us a black coat'), null);             // "us" the word, not the country
  assert.equal(countryInText('aussie shops, black dress'), 'AU');
  assert.equal(countryInText('NZ shops hoodie'), 'NZ');
  assert.equal(countryInText('an english shop, black trousers'), 'GB');
  assert.equal(countryInText('a south american style poncho'), null);
  assert.equal(parseRequest('black hoodie').country, null);
  // not named: the shopper's pick, else the UK
  assert.equal(withCountry(parseRequest('black hoodie'), 'CA').country, 'CA');
  assert.equal(withCountry(parseRequest('black hoodie'), 'nonsense').country, 'GB');
  assert.equal(withCountry(parseRequest('hoodie from australian shops'), 'US').country, 'AU');
});

test('budgets in dollars and euros', () => {
  assert.equal(parseRequest('jeans under $80').maxPrice, 80);
  assert.equal(parseRequest('hoodie max A$120').maxPrice, 120);
  assert.equal(parseRequest('dress under €60').maxPrice, 60);
  assert.equal(parseRequest('coat under 200 dollars').maxPrice, 200);
  assert.equal(parseRequest('boots under $1,200').maxPrice, 1200);
  const r = parseRequest('jacket between $50 and $150');
  assert.deepEqual([r.minPrice, r.maxPrice], [50, 150]);
  // the currency words aren't mistaken for the thing being looked for
  assert.equal(parseRequest('something nice under 50 bucks for a kilt').keyword, 'kilt');
});

test('shops are searched with the words used in their country', () => {
  const us = withCountry(parseRequest('black trousers'), 'US');
  assert.equal(searchText(us, { gender: false }), 'black pants');
  assert.equal(searchText(withCountry(parseRequest('navy jumper'), 'CA'), { gender: false }), 'navy sweater');
  assert.equal(searchText(withCountry(parseRequest('black trousers'), 'GB'), { gender: false }), 'black trousers');
  assert.deepEqual(searchQueries(withCountry(parseRequest('salopettes'), 'US'), { gender: false }).map(x => x.q), ['ski pants', 'snow pants']);
});

test('prices must be in the search country\'s currency', () => {
  const shop = { id: 'x', name: 'X' };
  const p = currency => ({ title: 'Black Hoodie', url: 'https://x.test/black-hoodie', price: 50, currency, variants: [] });
  const us = withCountry(parseRequest('black hoodie'), 'US');
  assert.ok(judge(p('USD'), us, shop).card);
  assert.equal(judge(p('USD'), us, shop).card.currency, 'USD');
  assert.equal(judge(p('GBP'), us, shop).reject, 'currency');
  const uk = withCountry(parseRequest('black hoodie'), 'GB');
  assert.equal(judge(p('EUR'), uk, shop).reject, 'currency');
  assert.equal(currencyOf('IE'), 'EUR');
});

test('which shops sell where', () => {
  assert.ok(shopSells({}, 'GB'));                      // the original shops: UK only
  assert.ok(!shopSells({}, 'US'));
  assert.ok(shopSells({ countries: ['GB', 'US'] }, 'US'));
  assert.ok(!shopSells({ countries: ['AU'] }, 'NZ'));
  assert.match(formatMoney(129, 'US'), /^\$129$/);
  assert.match(formatMoney(99.95, 'AU'), /99\.95/);
  assert.match(formatMoney(70, 'IE'), /€70/);
});
