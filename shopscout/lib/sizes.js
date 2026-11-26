// Size matching: waist sizes (38, W38, 38R, "38 31in"), letter sizes (S/M/L/XL)
// and dress sizes (UK 12). A 38" waist also loosely matches XL for joggers etc.

const LETTER_WORDS = {
  'EXTRASMALL': 'XS', 'XSMALL': 'XS', 'SMALL': 'S', 'MEDIUM': 'M', 'LARGE': 'L',
  'EXTRALARGE': 'XL', 'XLARGE': 'XL', 'XXLARGE': 'XXL', '2XL': 'XXL', 'XXXL': '3XL', 'XXXXL': '4XL',
};
const LETTERS = new Set(['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL']);

export function normLetter(s) {
  const k = String(s).toUpperCase().replace(/[\s-]/g, '');
  const v = LETTER_WORDS[k] || k;
  return LETTERS.has(v) ? v : null;
}

// Men's UK waist (inches) to the usual letter size.
export function waistToLetter(w) {
  if (w <= 28) return 'XS';
  if (w <= 31) return 'S';
  if (w <= 34) return 'M';
  if (w <= 37) return 'L';
  if (w <= 40) return 'XL';
  if (w <= 43) return 'XXL';
  if (w <= 46) return '3XL';
  return '4XL';
}

// Returns 'exact', 'approx' or false.
export function matchSize(label, want) {
  if (!label || !want) return false;
  const L = String(label).trim();
  const lead = L.match(/^\s*(?:UK\s*|W\s*)?(\d{1,2})(?!\d)/i);
  const firstWord = L.split(/[\s/_(,]+/)[0];
  if (want.kind === 'waist') {
    if (lead && +lead[1] === want.value) return 'exact';
    const letter = normLetter(firstWord) || normLetter(L);
    if (letter && letter === waistToLetter(want.value)) return 'approx';
    return false;
  }
  if (want.kind === 'letter') {
    const letter = normLetter(firstWord) || normLetter(L);
    return letter === want.value ? 'exact' : false;
  }
  if (want.kind === 'number') {
    return lead && +lead[1] === want.value ? 'exact' : false;
  }
  return false;
}

// Size buttons in the page itself (used when the structured data has no sizes).
export function sizesFromHtml(html) {
  const out = [];
  const re = /<(li|button|a|div|span|option)\b([^>]*\bdata-attr-value="([^"]+)"[^>]*)>([\s\S]{0,4000}?)<\/\1>/gi;
  for (const m of html.matchAll(re)) {
    const attrs = m[2];
    if (!/size/i.test(attrs)) continue;
    const text = m[4].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const label = (text && text.length < 30 ? text : m[3]).replace(/_/g, ' ');
    const cls = (attrs.match(/class="([^"]*)"/) || [])[1] || '';
    let inStock = null;
    const disabledAttr = /(?<![-\w])disabled(?![-\w=])|(?<![-\w])disabled="(?:disabled|true)"|aria-disabled="true"/i.test(attrs);
    if (disabledAttr || /unselectable|disabled|out-of-stock|outofstock|unavailable|sold-out|notify-me/i.test(cls)) inStock = false;
    else if (/\bselectable\b|in-stock/i.test(cls)) inStock = true;
    if (!out.some(o => o.size === label)) out.push({ size: label, inStock });
  }
  // If the page marks sold-out sizes ("notify me") but not available ones, the unmarked ones are available.
  if (out.some(o => o.inStock === false) && out.some(o => o.inStock === null) && !out.some(o => o.inStock === true)) {
    for (const o of out) if (o.inStock === null) o.inStock = true;
  }
  return out;
}

// Decide what we can say about the wanted size for a product's variants.
export function evaluateSize(variants, want) {
  if (!want) return { status: 'any' };
  const sized = variants.filter(v => v.size);
  if (!sized.length) return { status: 'unknown' };
  const hits = sized.map(v => ({ v, m: matchSize(v.size, want) })).filter(x => x.m);
  const allLabels = [...new Set(sized.map(v => v.size))];
  if (!hits.length) return { status: 'not_made', sizes: allLabels };
  const best = arr => (arr.find(x => x.m === 'exact') || arr[0]);
  const labels = arr => [...new Set(arr.map(x => x.v.size))];
  const inStock = hits.filter(x => x.v.inStock === true);
  if (inStock.length) return { status: 'in_stock', match: best(inStock).m, labels: labels(inStock), variants: inStock.map(x => x.v) };
  const maybe = hits.filter(x => x.v.inStock == null);
  if (maybe.length) return { status: 'listed', match: best(maybe).m, labels: labels(maybe), variants: maybe.map(x => x.v) };
  return { status: 'out_of_stock', labels: labels(hits) };
}
