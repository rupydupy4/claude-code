// Product feeds, accounts and alerts, using a temporary data folder and a made-up Awin-style feed
// (no network: every live shop is switched off for this test).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DATA = mkdtempSync(join(tmpdir(), 'shopscout-feeds-'));
process.env.SHOPSCOUT_DATA = DATA;
process.env.SHOPSCOUT_NO_BROWSER = '1';
after(() => rmSync(DATA, { recursive: true, force: true }));

const { parseCsv } = await import('../lib/csv.js');
const { readFeed } = await import('../lib/feeds.js');
const registry = await import('../shops/registry.js');
const users = await import('../lib/users.js');
const { checkSaved } = await import('../lib/alerts.js');
const { parseRequest } = await import('../lib/parse.js');
const { searchAll } = await import('../lib/searcher.js');

const HEAD = 'aw_deep_link,product_name,merchant_deep_link,aw_image_url,search_price,rrp_price,currency,brand_name,colour,Fashion:size,in_stock,Fashion:suitable_for,category_name,merchant_name';
const row = (name, slug, price, colour, sizes, extra = {}) => [
  `https://www.awin1.com/cread.php?awinmid=1234&awinaffid=5678&ued=https%3A%2F%2Fwww.exampleshop.co.uk%2Fp%2F${slug}`,
  `"${name}"`, `https://www.exampleshop.co.uk/p/${slug}`, `https://img.example/${slug}.jpg`, price, extra.rrp || '', extra.currency || 'GBP',
  'Example', colour, `"${sizes}"`, extra.stock ?? '1', extra.gender || 'Men', 'Trousers', 'Example Shop',
].join(',');
const FEED_1 = [HEAD,
  row('Slim Black Chino Trousers', 'slim-black-chino', '35.00', 'Black', '30,32,34,36,38', { rrp: '45.00' }),
  row('Navy Wool Trousers', 'navy-wool', '60.00', 'Navy', '32,34'),
  row('Black Joggers', 'black-joggers', '20.00', 'Black', 'S,M,L'),
  row('Womens Black Wide Leg Trousers', 'womens-wide', '30.00', 'Black', '8,10,12', { gender: 'Women' }),
  row('Euro Black Trousers', 'euro', '30.00', 'Black', '38', { currency: 'EUR' }),
].join('\n');

test('CSV reader handles quotes, commas and separators', () => {
  const { header, rows } = parseCsv('a,b,c\n1,"two, 2","say ""hi"""\r\n4,5,6\n');
  assert.deepEqual(header, ['a', 'b', 'c']);
  assert.deepEqual(rows, [['1', 'two, 2', 'say "hi"'], ['4', '5', '6']]);
  assert.deepEqual(parseCsv('a|b\nx|y').rows, [['x', 'y']]);
});

test('reading a feed: products, shop address and affiliate link', () => {
  const r = readFeed(FEED_1);
  assert.equal(r.products.length, 4); // the EUR product is left out
  assert.equal(r.domain, 'exampleshop.co.uk');
  assert.equal(r.merchant, 'Example Shop');
  assert.equal(r.affiliateTemplate, 'https://www.awin1.com/cread.php?awinmid=1234&awinaffid=5678&ued={url}');
  assert.deepEqual(r.products[0].s, ['30', '32', '34', '36', '38']);
  assert.throws(() => readFeed('foo,bar\n1,2'), /doesn't look like a product feed/);
});

test('a feed shop is searched like any other shop', async () => {
  for (const { shop } of registry.allShops()) registry.setEnabled(shop.id, false); // no live shops in this test
  const f = await registry.addFeed({ text: FEED_1 });
  assert.equal(f.name, 'Example Shop');
  assert.equal(registry.affiliateFor(f.id), 'https://www.awin1.com/cread.php?awinmid=1234&awinaffid=5678&ued={url}');
  assert.deepEqual(registry.activeShops().map(s => s.id), [f.id]);

  const { cards } = await searchAll(parseRequest('black trousers 38 waist under £50'));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].title, 'Example Slim Black Chino Trousers');
  assert.equal(cards[0].price, 35);
  assert.equal(cards[0].wasPrice, 45);
  assert.equal(cards[0].url, 'https://www.exampleshop.co.uk/p/slim-black-chino');
  assert.equal(cards[0].size.status, 'in_stock');

  const women = await searchAll(parseRequest("women's black trousers size 12"), { useCache: false });
  assert.deepEqual(women.cards.map(c => c.title), ['Example Womens Black Wide Leg Trousers']);
});

test('accounts: sign up rules and passwords', () => {
  assert.throws(() => users.createUser('not-an-email', 'longenough'), /valid email/);
  assert.throws(() => users.createUser('a@b.co', 'short'), /8 characters/);
  const u = users.createUser('Shopper@Example.com', 'correct horse');
  assert.equal(u.email, 'shopper@example.com');
  assert.throws(() => users.createUser('shopper@example.com', 'another one'), /already an account/);
  assert.ok(users.checkLogin('SHOPPER@example.com', 'correct horse'));
  assert.equal(users.checkLogin('shopper@example.com', 'wrong password'), null);
  assert.ok(!JSON.stringify(users.exportUser(u.id)).includes(u.hash)); // export never includes the password hash
});

test('alerts: only products that are new since last time', async () => {
  const u = users.checkLogin('shopper@example.com', 'correct horse');
  const s = users.addSaved(u.id, 'black trousers 38 waist under £50');
  // first check just learns what's there: no alert
  assert.equal((await checkSaved({ uid: u.id, sid: s.id, q: s.q })).length, 0);
  assert.equal(users.listAlerts(u.id).length, 0);

  // the shop adds a new pair: next check alerts about that one only
  const feedId = registry.activeShops()[0].id;
  const feed2 = FEED_1 + '\n' + row('Black Stretch Suit Trousers', 'black-suit', '42.00', 'Black', '36,38,40');
  const { storeProducts } = await import('../lib/feeds.js');
  storeProducts(feedId, readFeed(feed2).products);
  const fresh = await checkSaved({ uid: u.id, sid: s.id, q: s.q });
  assert.deepEqual(fresh.map(c => c.title), ['Example Black Stretch Suit Trousers']);
  const alerts = users.listAlerts(u.id);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].read, false);
  assert.equal(alerts[0].items[0].price, 42);

  // and nothing new the time after
  assert.equal((await checkSaved({ uid: u.id, sid: s.id, q: s.q })).length, 0);
  users.markAlertsRead(u.id);
  assert.equal(users.publicUser(users.getUser(u.id)).unread, 0);
});

test('deleting an account removes everything', () => {
  const u = users.checkLogin('shopper@example.com', 'correct horse');
  assert.ok(users.deleteUser(u.id));
  assert.equal(users.getUser(u.id), null);
  assert.equal(users.checkLogin('shopper@example.com', 'correct horse'), null);
});
