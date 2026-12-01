import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest } from '../lib/parse.js';
import { judge } from '../lib/match.js';
import { matchSize, evaluateSize, sizesFromHtml } from '../lib/sizes.js';
import { productFromPage } from '../lib/jsonld.js';

const shop = { id: 'test', name: 'Test Shop' };
const product = (over = {}) => ({
  title: 'Slim Fit Black Trousers', url: 'https://shop.example/p/slim-black-trousers', image: 'https://img/1.jpg',
  currency: 'GBP', price: 35, inStock: true,
  variants: [
    { size: '36R', colour: null, price: 35, inStock: true },
    { size: '38R', colour: null, price: 35, inStock: true },
    { size: '40R', colour: null, price: 35, inStock: false },
  ],
  ...over,
});

test('size matching', () => {
  assert.equal(matchSize('38R', { kind: 'waist', value: 38 }), 'exact');
  assert.equal(matchSize('W38 L32', { kind: 'waist', value: 38 }), 'exact');
  assert.equal(matchSize('38 31in', { kind: 'waist', value: 38 }), 'exact');
  assert.equal(matchSize('XL', { kind: 'waist', value: 38 }), 'approx');
  assert.equal(matchSize('36R', { kind: 'waist', value: 38 }), false);
  assert.equal(matchSize('Medium', { kind: 'letter', value: 'M' }), 'exact');
  assert.equal(matchSize('UK 12', { kind: 'number', value: 12 }), 'exact');
});

test('a matching product becomes a card with its size confirmed', () => {
  const r = judge(product(), parseRequest('black trousers 38 waist under £50'), shop);
  assert.ok(r.card);
  assert.equal(r.card.size.status, 'in_stock');
  assert.deepEqual(r.card.size.labels, ['38R']);
  assert.equal(r.card.price, 35);
});

test('products are left out for the right reasons', () => {
  const req = parseRequest('black trousers 38 waist under £50');
  assert.equal(judge(product({ price: 60, variants: [{ size: '38R', price: 60, inStock: true }] }), req, shop).reject, 'price');
  assert.equal(judge(product(), parseRequest('black trousers 40 waist'), shop).reject, 'size');       // 40 sold out
  assert.equal(judge(product(), parseRequest('black trousers 42 waist'), shop).reject, 'size');       // not made
  assert.equal(judge(product({ title: 'Slim Fit Navy Trousers', url: 'https://shop.example/p/navy' }), req, shop).reject, 'colour');
  assert.equal(judge(product({ title: 'Black Hoodie', url: 'https://shop.example/p/hoodie' }), req, shop).reject, 'item');
  assert.equal(judge(product({ title: "Women's Black Trousers" }), req, shop).reject, 'gender');
  assert.equal(judge(product({ title: 'Black Pyjama Trousers' }), req, shop).reject, 'item');
  assert.equal(judge(product({ title: 'Boys Black Trousers' }), req, shop).reject, 'kids');
  assert.equal(judge(product({ currency: 'EUR' }), req, shop).reject, 'currency');
  assert.equal(judge(product(), parseRequest('black linen trousers 38 waist'), shop).reject, 'style');
  assert.ok(judge(product({ title: 'Black Linen Trousers' }), parseRequest('black linen trousers 38 waist'), shop).card);
});

test('colour variants pick the right colour', () => {
  const p = product({
    title: 'Chinos', url: 'https://shop.example/p/chinos',
    variants: [
      { size: '38', colour: 'Navy', price: 30, inStock: true, image: 'navy.jpg' },
      { size: '38', colour: 'Black', price: 25, inStock: true, image: 'black.jpg', url: 'https://shop.example/p/chinos#black' },
    ],
  });
  const r = judge(p, parseRequest('black chinos 38 waist'), shop);
  assert.equal(r.card.image, 'black.jpg');
  assert.equal(r.card.price, 25);
  assert.equal(r.card.url, 'https://shop.example/p/chinos#black');
});

test('size status when the shop gives no sizes', () => {
  assert.equal(evaluateSize([], { kind: 'waist', value: 38 }).status, 'unknown');
  const r = judge(product({ title: 'Black Twill Trousers W38 L29', variants: [] }), parseRequest('black trousers 38 waist'), shop);
  assert.equal(r.card.size.status, 'in_stock');
  assert.equal(judge(product({ title: 'Black Twill Trousers W34 L29', variants: [] }), parseRequest('black trousers 38 waist'), shop).reject, 'size');
});

test('size buttons read from a product page', () => {
  const html = `
    <li class="size-attribute selectable" data-attr-value="10_s">10 S</li>
    <li class="size-attribute unselectable" data-attr-value="12_s">12 S</li>
    <button class="size-button notify-me-available" data-attr-value="078">28/30 <svg></svg></button>
    <span class="swatch colour" data-attr-value="black">Black</span>`;
  const sizes = sizesFromHtml(html);
  assert.deepEqual(sizes.map(s => s.size), ['10 S', '12 S', '28/30']);
  assert.equal(sizes[0].inStock, true);
  assert.equal(sizes[1].inStock, false);
  assert.equal(sizes[2].inStock, false);
});

test('product data read from page markup', () => {
  const html = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'ProductGroup', name: 'Tailored Trousers', image: ['https://img/t.jpg'],
    hasVariant: [
      { '@type': 'Product', size: '38R', color: 'Black', offers: { price: '29.98', priceCurrency: 'GBP', availability: 'InStock' } },
      { '@type': 'Product', size: '40R', color: 'Black', offers: { price: '29.98', priceCurrency: 'GBP', availability: 'https://schema.org/OutOfStock' } },
    ],
  })}</script>`;
  const p = productFromPage(html, 'https://shop.example/p/tailored');
  assert.equal(p.title, 'Tailored Trousers');
  assert.equal(p.price, 29.98);
  assert.equal(p.variants.length, 2);
  assert.equal(p.variants[1].inStock, false);

  const meta = productFromPage('<meta property="og:title" content="Black Jeans | Shop"><meta property="og:image" content="https://img/j.jpg"><meta property="og:product:price:amount" content="57.00">', 'https://shop.example/j');
  assert.equal(meta.title, 'Black Jeans');
  assert.equal(meta.price, 57);
});

test('products are tagged men\'s or women\'s, and ski trousers match their many names', async () => {
  const { genderOf, pickBalanced } = await import('../lib/match.js');
  assert.equal(genderOf('Nevica Vail Ski Pant Mens'), 'men');
  assert.equal(genderOf("Roxy Women's Arctic Pant"), 'women');
  assert.equal(genderOf('Luxe Ski Pants'), null);
  assert.equal(genderOf('Luxe Ski Pants', { sells: 'women' }), 'women');
  const req = parseRequest('salopettes');
  for (const title of ['Dare 2B Rove Warm Lined Salopettes', 'Slim Ski Pants', "Women's Gingham Ski Trousers", 'Spyder Snow Pants']) {
    assert.ok(judge({ title, url: 'https://x.test/p', price: 50, variants: [] }, req, { id: 'x', name: 'X' }).card, title);
  }
  assert.ok(!judge({ title: 'Slim Chino Trousers', url: 'https://x.test/p', price: 50, variants: [] }, req, { id: 'x', name: 'X' }).card);
  // taking turns: a women's-heavy shop page can't fill every slot
  const picked = pickBalanced([
    { gender: 'men', links: ['https://x.test/m1-salopettes', 'https://x.test/m2-salopettes'] },
    { gender: 'women', links: ['https://x.test/w1-salopettes', 'https://x.test/w2-salopettes', 'https://x.test/w3-salopettes'] },
  ], req, 3);
  assert.deepEqual(picked, ['https://x.test/m1-salopettes', 'https://x.test/w1-salopettes', 'https://x.test/m2-salopettes']);
});

test('trainer socks and liners are not trainers', () => {
  const req = parseRequest('white trainers');
  const shoe = { title: 'Court Trainers White', url: 'https://shop.example/p/court-trainers', currency: 'GBP', price: 60, inStock: true, variants: [] };
  assert.ok(judge(shoe, req, shop).card);
  assert.equal(judge({ ...shoe, title: '5 Pack Trainer Socks White' }, req, shop).reject, 'item');
  assert.equal(judge({ ...shoe, title: "Men's Trainer Liner White" }, req, shop).reject, 'item');
});

test('brands are read from the request and required in results', () => {
  const p = parseRequest('Stone Island jumper');
  assert.equal(p.brand, 'Stone Island'); assert.equal(p.colour, null); assert.equal(p.item, 'jumper');
  const nb = parseRequest('New Balance 550 size 9');
  assert.equal(nb.brand, 'New Balance'); assert.equal(nb.model, '550');
  assert.equal(parseRequest('north face puffer under £200').brand, 'The North Face');
  assert.equal(parseRequest('Ralph Lauren polo').item, 'polo');
  assert.equal(parseRequest("levis 501 jeans").model, '501');
  assert.equal(parseRequest('a supreme quality hoodie').brand, null);   // ordinary word
  assert.equal(parseRequest('Supreme hoodie').brand, 'Supreme');
  const req = parseRequest('nike hoodie');
  const base = { url: 'https://shop.example/p/x', currency: 'GBP', price: 60, inStock: true, variants: [] };
  assert.ok(judge({ ...base, title: 'Tech Fleece Hoodie', brand: 'NIKE' }, req, shop).card);
  assert.equal(judge({ ...base, title: 'Heavyweight Hoodie', brand: 'Finisterre' }, req, shop).reject, 'brand');
  assert.ok(judge({ ...base, title: 'Nike Club Hoodie' }, req, shop).card);
  assert.equal(judge({ ...base, title: 'New Balance 990v6', brand: 'New Balance' }, parseRequest('new balance 550'), shop).reject, 'model');
});

test('the brand name itself is not the item', () => {
  const req = parseRequest('Ralph Lauren polo');
  const base = { url: 'https://shop.example/p/x', currency: 'GBP', price: 90, inStock: true, variants: [], brand: 'Polo Ralph Lauren' };
  assert.equal(judge({ ...base, title: 'Polo Ralph Lauren Button Down Flannel Shirt' }, req, shop).reject, 'item');
  assert.ok(judge({ ...base, title: 'Polo Ralph Lauren Custom Fit Polo Shirt' }, req, shop).card);
});

test('brand searches link to the brand site, with the shop kept', () => {
  const req = parseRequest('Nike hoodie');
  const p = { title: 'Nike Park 20 Pullover Fleeced Hoodie', brand: 'Nike', url: 'https://shop.example/p/x', currency: 'GBP', price: 40, inStock: true, variants: [] };
  const c = judge(p, req, { id: 'pd', name: 'Pro:Direct Sport' }).card;
  assert.equal(c.brandUrl, 'https://www.nike.com/gb/w?q=Park%2020%20Pullover%20Fleeced%20Hoodie');
  assert.equal(c.brandSite, 'nike.com');
  assert.equal(c.url, 'https://shop.example/p/x');
  assert.equal(judge(p, parseRequest('hoodie'), { name: 'X' }).card.brandUrl, null);          // no brand asked for
  assert.equal(judge({ ...p, title: 'Basic Tee', brand: 'Stüssy' }, parseRequest('stussy tee'), { name: 'Stüssy' }).card.brandUrl, null); // the brand's own shop
});

test('ski brands marking sides with W / M', () => {
  const base = { url: 'https://atomic.example/products/revent', currency: 'GBP', price: 300, inStock: true, variants: [], category: 'Jackets ski jacket' };
  const men = parseRequest('mens ski jacket');
  assert.equal(judge({ ...base, title: 'W Revent 2L Jacket' }, men, { name: 'Atomic' }).reject, 'gender');
  assert.equal(judge({ ...base, title: 'Revent 3L Jacket W' }, men, { name: 'Atomic' }).reject, 'gender');
  assert.ok(judge({ ...base, title: 'Revent 3L Jacket M' }, men, { name: 'Atomic' }).card);
  assert.equal(judge({ ...base, title: 'Revent 3L Jacket M' }, parseRequest('ski jacket'), { name: 'Atomic' }).card.gender, 'men');
});

test('a brand name used as an ordinary word in a product name is not that brand', () => {
  const req = parseRequest('dope snow');
  const base = { url: 'https://shop.example/products/x', currency: 'GBP', price: 20, inStock: true, variants: [] };
  assert.equal(judge({ ...base, title: 'Dope Graphic Tee', brand: 'Fashion Nova' }, req, { name: 'Fashion Nova' }).reject, 'brand');
  assert.ok(judge({ ...base, title: 'Dope Snow Annok Jacket', brand: 'Dope' }, req, { name: 'Some Shop' }).card);
  assert.ok(judge({ ...base, title: 'Dope Snow Annok Jacket', brand: 'Snow Distributors Ltd' }, req, { name: 'Some Shop' }).card);
  // collaborations still count: "Carhartt WIP x Nike Hoodie"
  assert.ok(judge({ ...base, title: 'Carhartt WIP x Nike Hoodie', brand: 'Carhartt WIP' }, parseRequest('Nike hoodie'), { name: 'END.' }).card);
  assert.equal(parseRequest('Line skis').brand, 'Line');
  assert.equal(parseRequest('black long line coat').brand, null);
});
