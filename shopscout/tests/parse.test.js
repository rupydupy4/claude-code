import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest, searchText, hasSomethingToFind } from '../lib/parse.js';
import { judge } from '../lib/match.js';

test('the original example request', () => {
  const r = parseRequest("I would like to buy a pair of black trousers, size 38 waist, from an English shop and spend no more than £50");
  assert.equal(r.colour, 'black');
  assert.equal(r.item, 'trousers');
  assert.deepEqual(r.size, { kind: 'waist', value: 38 });
  assert.equal(r.maxPrice, 50);
  assert.equal(r.gender, 'men'); // waist sizes imply menswear
  assert.ok(r.extras.includes('UK shops'));
});

test('price formats', () => {
  assert.equal(parseRequest('black jeans under 40 quid').maxPrice, 40);
  assert.equal(parseRequest('black jeans max £35.50').maxPrice, 35.5);
  assert.equal(parseRequest('navy coat £80').maxPrice, 80);
  assert.equal(parseRequest('budget of £60 for a red dress').maxPrice, 60);
  const between = parseRequest('grey jumper between £20 and £40');
  assert.equal(between.minPrice, 20); assert.equal(between.maxPrice, 40);
  assert.equal(parseRequest('white shirt').maxPrice, null);
});

test('sizes', () => {
  assert.deepEqual(parseRequest('black jeans W34').size, { kind: 'waist', value: 34 });
  assert.deepEqual(parseRequest('hoodie size medium').size, { kind: 'letter', value: 'M' });
  assert.deepEqual(parseRequest('t-shirt size XL').size, { kind: 'letter', value: 'XL' });
  assert.deepEqual(parseRequest('womens dress size 12').size, { kind: 'number', value: 12 });
  assert.deepEqual(parseRequest('trainers uk 9').size, { kind: 'number', value: 9 });
  assert.deepEqual(parseRequest('navy chinos size 36').size, { kind: 'waist', value: 36 });
});

test('gender', () => {
  assert.equal(parseRequest("women's black trousers").gender, 'women');
  assert.equal(parseRequest('mens hoodie').gender, 'men');
  assert.equal(parseRequest('a scarf for my wife').gender, 'women');
  assert.equal(parseRequest('red jumper').gender, null);
});

test('items, styles and unknown items', () => {
  const g = parseRequest('red sequin ballgown size 8 under £100');
  assert.equal(g.item, 'dress'); assert.deepEqual(g.styles, ['sequin']); assert.equal(g.colour, 'red');
  const l = parseRequest('beige linen wide leg trousers');
  assert.equal(l.item, 'trousers'); assert.ok(l.styles.includes('linen')); assert.ok(l.styles.includes('wide leg'));
  assert.deepEqual(parseRequest('blue jeans').styles, []);              // "denim" isn't required for jeans
  assert.equal(parseRequest('green cords').styles[0], 'corduroy');
  const k = parseRequest('tartan kilt under £100');
  assert.equal(k.item, null); assert.equal(k.keyword, 'kilt');
  assert.equal(parseRequest('gray hoodie').colour, 'grey');
  assert.equal(hasSomethingToFind(parseRequest('hello there')), true); // "there" becomes a keyword...
  assert.equal(hasSomethingToFind(parseRequest('under £50')), false);  // ...but price alone isn't a request
});

test('what gets typed into shop search boxes', () => {
  assert.equal(searchText(parseRequest('black trousers 38 waist under £50')), 'mens black trousers');
  assert.equal(searchText(parseRequest('black trousers 38 waist'), { gender: false }), 'black trousers');
  assert.equal(searchText(parseRequest('beige linen trousers')), 'beige linen trousers');
  assert.equal(searchText(parseRequest('smart navy trousers')), 'navy trousers'); // soft style not typed
});

test('skiwear: salopettes, ski trousers, ski pants all mean the same thing', async () => {
  const { searchQueries } = await import('../lib/parse.js');
  for (const q of ['salopettes', 'ski trousers', 'ski pants', 'snow trousers', 'ski salopettes']) {
    assert.equal(parseRequest(q).item, 'ski trousers', q);
  }
  // shops are searched with the words they use, for men and women when not said
  const qs = searchQueries(parseRequest('salopettes')).map(x => x.q);
  assert.deepEqual(qs, ['mens ski pants', 'womens ski pants', 'mens salopettes', 'womens salopettes']);
  assert.deepEqual(searchQueries(parseRequest("men's salopettes")).map(x => x.q), ['mens ski pants', 'mens salopettes']);
  // a shop that only sells one side isn't searched twice
  assert.equal(searchQueries(parseRequest('salopettes'), { shop: { sells: 'women' } }).length, 2);
});

test('describing words we do not know are kept for the shop search', () => {
  const r = parseRequest('golf trousers 34 waist');
  assert.equal(r.item, 'trousers');
  assert.deepEqual(r.modifiers, ['golf']);
  assert.equal(searchText(r), 'mens golf trousers');
  assert.equal(parseRequest('kilts').keywordSearch, 'kilts'); // typed as written
  assert.equal(parseRequest('kilts').keyword, 'kilt'); // matched on the singular
});

test('ski brands are understood', () => {
  assert.equal(parseRequest('Helly Hansen ski jacket').brand, 'Helly Hansen');
  assert.equal(parseRequest('mens 66 north jacket').brand, '66°North');
  assert.equal(parseRequest('Atomic ski jacket').brand, 'Atomic');
  assert.equal(parseRequest('an atomic orange ski jacket').brand, null);     // ordinary word, lower case
  assert.equal(parseRequest('siroko goggles').brand, 'Siroko');
  assert.equal(parseRequest('mens ski jacket').brand, null);
  // a brand's own shop counts as that brand even when its brand field is a stock code
  const base = { url: 'https://goldbergh.example/products/porter', currency: 'GBP', price: 300, inStock: true, variants: [] };
  assert.ok(judge({ ...base, title: 'PORTER ski jacket', brand: 'GB00214264' }, parseRequest('goldbergh ski jacket'), { name: 'Goldbergh' }).card);
});
