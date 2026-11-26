// Turns a plain-English request into search filters.
// "black trousers, 38 waist, English shop, no more than £50"
//   -> { colour: 'black', item: 'trousers', size: {kind:'waist', value:38}, maxPrice: 50 }

const COLOURS = ['black', 'navy', 'blue', 'grey', 'gray', 'charcoal', 'white', 'cream', 'ecru', 'beige', 'stone',
  'khaki', 'green', 'olive', 'brown', 'tan', 'camel', 'red', 'burgundy', 'pink', 'purple', 'yellow', 'orange', 'gold', 'silver'];
const COLOUR_ALIASES = { gray: 'grey' };

// item -> words that count as that item in a product title
export const ITEMS = {
  trousers: ['trouser', 'chino', 'cargo', 'slacks', 'pants'],
  jeans: ['jean', 'denim'],
  chinos: ['chino'],
  joggers: ['jogger', 'jogging bottom', 'track pant', 'sweatpant'],
  shorts: ['short'],
  shirt: ['shirt'],
  't-shirt': ['t-shirt', 'tee'],
  jumper: ['jumper', 'sweater', 'knit', 'cardigan'],
  hoodie: ['hoodie', 'hooded'],
  sweatshirt: ['sweatshirt'],
  jacket: ['jacket'],
  coat: ['coat', 'parka'],
  blazer: ['blazer'],
  suit: ['suit'],
  dress: ['dress'],
  skirt: ['skirt'],
  top: ['top', 'blouse'],
  trainers: ['trainer', 'sneaker'],
  shoes: ['shoe', 'loafer', 'brogue', 'derby', 'oxford'],
  boots: ['boot'],
};
const ITEM_WORDS = {
  trouser: 'trousers', trousers: 'trousers', pants: 'trousers', slacks: 'trousers',
  jean: 'jeans', jeans: 'jeans', chino: 'chinos', chinos: 'chinos',
  jogger: 'joggers', joggers: 'joggers', 'jogging bottoms': 'joggers', trackies: 'joggers', 'tracksuit bottoms': 'joggers',
  shorts: 'shorts', shirt: 'shirt', shirts: 'shirt', 't-shirt': 't-shirt', tshirt: 't-shirt', 't shirt': 't-shirt', tee: 't-shirt',
  jumper: 'jumper', jumpers: 'jumper', sweater: 'jumper', hoodie: 'hoodie', hoody: 'hoodie', sweatshirt: 'sweatshirt',
  jacket: 'jacket', jackets: 'jacket', coat: 'coat', coats: 'coat', blazer: 'blazer', suit: 'suit',
  dress: 'dress', dresses: 'dress', skirt: 'skirt', top: 'top', tops: 'top', blouse: 'top',
  trainers: 'trainers', sneakers: 'trainers', shoes: 'shoes', boots: 'boots',
};

export function parseRequest(text) {
  const raw = String(text || '').trim();
  const t = ' ' + raw.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ') + ' ';
  const out = { raw, colour: null, item: null, size: null, maxPrice: null, minPrice: null, gender: null, extras: [] };

  // price
  let m = t.match(/between\s*£?\s*(\d+(?:\.\d+)?)\s*(?:and|-|to)\s*£?\s*(\d+(?:\.\d+)?)/);
  if (m) { out.minPrice = +m[1]; out.maxPrice = +m[2]; }
  else {
    m = t.match(/(?:under|below|less than|no more than|not more than|max(?:imum)?(?: of)?|up to|within|budget(?: of| is)?|spend(?: no more than| up to| at most)?|at most|<)\s*£\s*(\d+(?:\.\d+)?)/)
      || t.match(/(?:under|below|less than|no more than|max(?:imum)?|up to|budget(?: of)?|at most)\s*(\d+(?:\.\d+)?)\s*(?:pounds|quid|gbp)/)
      || t.match(/£\s*(\d+(?:\.\d+)?)/)
      || t.match(/(\d+(?:\.\d+)?)\s*(?:pounds|quid|gbp)\b/);
    if (m) out.maxPrice = +m[1];
  }

  // gender
  if (/\b(women|womens|women's|ladies|lady's|female|her)\b/.test(t)) out.gender = 'women';
  else if (/\b(men|mens|men's|male|gents|him)\b/.test(t)) out.gender = 'men';

  // colour
  for (const c of COLOURS) if (new RegExp(`\\b${c}\\b`).test(t)) { out.colour = COLOUR_ALIASES[c] || c; break; }

  // item (longest phrase first)
  for (const w of Object.keys(ITEM_WORDS).sort((a, b) => b.length - a.length)) {
    if (new RegExp(`\\b${w.replace('-', '[- ]?')}\\b`).test(t)) { out.item = ITEM_WORDS[w]; break; }
  }

  // size
  m = t.match(/(\d{2})\s*(?:"|''|inch(?:es)?|in)?\s*waist/) || t.match(/waist(?: size)?(?: of)?\s*(\d{2})/) || t.match(/\bw\s?(\d{2})\b/);
  if (m) out.size = { kind: 'waist', value: +m[1] };
  if (!out.size) {
    m = t.match(/\bsize\s*(xxs|xs|s|m|l|xl|xxl|2xl|3xl|4xl|small|medium|large|extra large|x-large)\b/)
      || t.match(/\b(xxs|xs|xl|xxl|2xl|3xl|4xl|small|medium|large|extra large|x-large)\b/);
    if (m) {
      const map = { small: 'S', medium: 'M', large: 'L', 'extra large': 'XL', 'x-large': 'XL', '2xl': 'XXL' };
      out.size = { kind: 'letter', value: map[m[1]] || m[1].toUpperCase() };
    }
  }
  if (!out.size) {
    m = t.match(/\bsize\s*(?:uk\s*)?(\d{1,2})\b/);
    if (m) {
      const n = +m[1];
      const legwear = ['trousers', 'jeans', 'chinos', 'shorts'].includes(out.item);
      out.size = legwear && n >= 26 && out.gender !== 'women' ? { kind: 'waist', value: n } : { kind: 'number', value: n };
    }
  }

  // Waist sizes in inches are menswear sizing in UK shops.
  if (!out.gender && out.size?.kind === 'waist') { out.gender = 'men'; out.genderGuessed = true; }

  if (/\b(english|british|uk|england)\b/.test(t)) out.extras.push('UK shops');
  return out;
}

export function describeSize(size) {
  if (!size) return null;
  if (size.kind === 'waist') return `${size.value}" waist`;
  if (size.kind === 'letter') return `Size ${size.value}`;
  return `Size ${size.value}`;
}
