import { COUNTRIES, LOCAL_TERMS, DEFAULT_COUNTRY, countryInText, validCountry } from './countries.js';

// Turns a plain-English request into search filters.
// "black linen trousers, 38 waist, English shop, no more than £50"
//   -> { colour: 'black', item: 'trousers', styles: ['linen'], size: {kind:'waist', value:38}, maxPrice: 50 }

const COLOURS = ['black', 'navy', 'blue', 'grey', 'gray', 'charcoal', 'white', 'cream', 'ivory', 'ecru', 'beige', 'stone',
  'khaki', 'green', 'olive', 'brown', 'tan', 'camel', 'chocolate', 'red', 'burgundy', 'pink', 'purple', 'lilac', 'yellow',
  'orange', 'gold', 'silver', 'teal', 'denim blue', 'multi'];
const COLOUR_ALIASES = { gray: 'grey', ivory: 'cream', 'denim blue': 'blue' };

// The names shops use for each colour ("beige" trousers are usually called stone, sand or natural).
export const COLOUR_FAMILY = {
  black: ['black', 'jet', 'onyx'],
  navy: ['navy', 'midnight', 'dark blue', 'ink'],
  blue: ['blue', 'cobalt', 'indigo', 'sky', 'cornflower', 'teal', 'mid wash', 'light wash'],
  grey: ['grey', 'gray', 'charcoal', 'marl', 'slate', 'graphite'],
  charcoal: ['charcoal', 'dark grey', 'graphite'],
  white: ['white', 'off white', 'off-white', 'optic'],
  cream: ['cream', 'ivory', 'ecru', 'off white', 'off-white', 'oatmeal', 'vanilla'],
  ecru: ['ecru', 'cream', 'natural', 'oatmeal'],
  beige: ['beige', 'stone', 'sand', 'natural', 'oatmeal', 'taupe', 'putty', 'neutral', 'ecru', 'biscuit', 'khaki'],
  stone: ['stone', 'sand', 'beige', 'natural', 'putty'],
  khaki: ['khaki', 'olive', 'sage', 'military', 'army'],
  green: ['green', 'olive', 'khaki', 'sage', 'forest', 'bottle', 'emerald', 'mint'],
  olive: ['olive', 'khaki', 'sage'],
  brown: ['brown', 'chocolate', 'tan', 'camel', 'coffee', 'mocha', 'chestnut', 'tobacco', 'rust'],
  tan: ['tan', 'camel', 'cognac', 'caramel'],
  camel: ['camel', 'tan', 'caramel'],
  chocolate: ['chocolate', 'dark brown'],
  red: ['red', 'scarlet', 'crimson', 'cherry'],
  burgundy: ['burgundy', 'wine', 'oxblood', 'maroon', 'berry', 'plum'],
  pink: ['pink', 'rose', 'blush', 'fuchsia', 'coral'],
  purple: ['purple', 'lilac', 'lavender', 'plum', 'violet'],
  lilac: ['lilac', 'lavender'],
  yellow: ['yellow', 'mustard', 'lemon', 'ochre'],
  orange: ['orange', 'rust', 'burnt orange', 'terracotta'],
  gold: ['gold'], silver: ['silver'], teal: ['teal'], multi: ['multi', 'print', 'pattern'],
};

// item -> words that count as that item in a product title
export const ITEMS = {
  trousers: ['trouser', 'chino', 'cargo', 'slacks', 'pants'],
  jeans: ['jean', 'denim'],
  chinos: ['chino'],
  joggers: ['jogger', 'jogging bottom', 'track pant', 'sweatpant', 'trackie'],
  leggings: ['legging'],
  shorts: ['short'],
  skirt: ['skirt'],
  dress: ['dress', 'gown'],
  jumpsuit: ['jumpsuit', 'playsuit', 'romper'],
  shirt: ['shirt'],
  't-shirt': ['t-shirt', 'tee'],
  polo: ['polo'],
  top: ['top', 'blouse', 'cami', 'bodysuit'],
  jumper: ['jumper', 'sweater', 'knit', 'cardigan'],
  cardigan: ['cardigan'],
  hoodie: ['hoodie', 'hooded', 'hoody', 'hood'], // NZ/AU shops often say "hood" ("Stocker Hood")
  sweatshirt: ['sweatshirt'],
  jacket: ['jacket', 'bomber', 'overshirt'],
  coat: ['coat', 'parka', 'mac', 'trench', 'puffer'],
  gilet: ['gilet', 'vest'],
  blazer: ['blazer'],
  suit: ['suit'],
  waistcoat: ['waistcoat'],
  pyjamas: ['pyjama', 'pj', 'nightwear'],
  swimwear: ['swim', 'bikini', 'trunk'],
  socks: ['sock'],
  underwear: ['boxer', 'brief', 'trunk', 'knicker', 'underwear'],
  trainers: ['trainer', 'sneaker'],
  shoes: ['shoe', 'loafer', 'brogue', 'derby', 'oxford', 'heel', 'pump', 'flat'],
  boots: ['boot'],
  sandals: ['sandal', 'slider', 'flip flop'],
  bag: ['bag', 'tote', 'backpack', 'rucksack'],
  hat: ['hat', 'beanie', 'cap'],
  scarf: ['scarf'],
  gloves: ['glove'],
  belt: ['belt'],
  tie: ['tie'],
  // skiwear: shops call the same thing salopettes, ski pants, snow pants...
  'ski trousers': ['salopette', 'ski pant', 'ski trouser', 'ski bottom', 'ski bib', 'bib pant', 'snow pant', 'snow trouser', 'snowboard pant', 'snowboard trouser'],
  'ski jacket': ['ski jacket', 'snow jacket', 'snowboard jacket', 'ski coat'],
  'base layer': ['base layer', 'baselayer', 'thermal'],
};

// What to type into a shop's search box for an item, when the item's own name isn't what shops use.
// Several phrases = several searches, merged.
export const SEARCH_AS = {
  'ski trousers': ['ski pants', 'salopettes'],
  'ski jacket': ['ski jacket'],
  'base layer': ['base layer'],
};
const ITEM_WORDS = {
  trouser: 'trousers', trousers: 'trousers', pants: 'trousers', slacks: 'trousers',
  jean: 'jeans', jeans: 'jeans', chino: 'chinos', chinos: 'chinos',
  jogger: 'joggers', joggers: 'joggers', 'jogging bottoms': 'joggers', trackies: 'joggers', 'tracksuit bottoms': 'joggers', sweatpants: 'joggers',
  leggings: 'leggings', shorts: 'shorts', skirt: 'skirt', skirts: 'skirt',
  dress: 'dress', dresses: 'dress', gown: 'dress', ballgown: 'dress', 'ball gown': 'dress',
  jumpsuit: 'jumpsuit', playsuit: 'jumpsuit',
  shirt: 'shirt', shirts: 'shirt', 't-shirt': 't-shirt', tshirt: 't-shirt', 't shirt': 't-shirt', tee: 't-shirt', tees: 't-shirt',
  polo: 'polo', 'polo shirt': 'polo', top: 'top', tops: 'top', blouse: 'top', blouses: 'top',
  jumper: 'jumper', jumpers: 'jumper', sweater: 'jumper', knitwear: 'jumper', cardigan: 'cardigan', cardi: 'cardigan',
  hoodie: 'hoodie', hoodies: 'hoodie', hoody: 'hoodie', sweatshirt: 'sweatshirt',
  jacket: 'jacket', jackets: 'jacket', bomber: 'jacket', coat: 'coat', coats: 'coat', parka: 'coat', raincoat: 'coat', mac: 'coat',
  trench: 'coat', 'puffer jacket': 'coat', puffer: 'coat', gilet: 'gilet', blazer: 'blazer', suit: 'suit', suits: 'suit',
  waistcoat: 'waistcoat', pyjamas: 'pyjamas', pjs: 'pyjamas', pajamas: 'pyjamas',
  swimsuit: 'swimwear', bikini: 'swimwear', 'swim shorts': 'swimwear', swimwear: 'swimwear', trunks: 'swimwear',
  socks: 'socks', boxers: 'underwear', briefs: 'underwear', underwear: 'underwear',
  trainers: 'trainers', sneakers: 'trainers', shoes: 'shoes', loafers: 'shoes', heels: 'shoes', brogues: 'shoes',
  boots: 'boots', sandals: 'sandals', sliders: 'sandals', bag: 'bag', handbag: 'bag', backpack: 'bag',
  hat: 'hat', beanie: 'hat', cap: 'hat', scarf: 'scarf', gloves: 'gloves', belt: 'belt', tie: 'tie',
  salopettes: 'ski trousers', salopette: 'ski trousers', 'ski salopettes': 'ski trousers', 'ski trousers': 'ski trousers',
  'ski trouser': 'ski trousers', 'ski pants': 'ski trousers', 'ski pant': 'ski trousers', 'ski bottoms': 'ski trousers',
  'snow trousers': 'ski trousers', 'snow pants': 'ski trousers', 'snowboard pants': 'ski trousers', 'snowboard trousers': 'ski trousers',
  'ski bibs': 'ski trousers', 'bib pants': 'ski trousers', 'ski bib': 'ski trousers',
  'ski jacket': 'ski jacket', 'ski jackets': 'ski jacket', 'ski coat': 'ski jacket', 'snow jacket': 'ski jacket', 'snowboard jacket': 'ski jacket',
  'base layer': 'base layer', 'base layers': 'base layer', baselayer: 'base layer', thermals: 'base layer',
};

// Style words: when asked for, results must have them (e.g. "linen trousers" -> only linen).
// key -> words that count in a product name/address
export const STYLES = {
  linen: ['linen'], cotton: ['cotton'], wool: ['wool', 'merino'], cashmere: ['cashmere'], leather: ['leather'],
  'faux leather': ['faux leather', 'pu'], suede: ['suede'], velvet: ['velvet'], corduroy: ['corduroy', 'cord'],
  satin: ['satin'], silk: ['silk'], sequin: ['sequin'], denim: ['denim'], fleece: ['fleece'], knitted: ['knit'],
  'wide leg': ['wide leg', 'wide-leg', 'wide'], slim: ['slim'], skinny: ['skinny'], straight: ['straight'],
  tapered: ['tapered'], relaxed: ['relaxed', 'loose'], bootcut: ['bootcut'], flared: ['flare'], cargo: ['cargo'],
  'high waisted': ['high waist', 'high-waist', 'high rise'], cropped: ['crop'], pleated: ['pleat'], oversized: ['oversized'],
  hooded: ['hood'], waterproof: ['waterproof'], padded: ['padded', 'puffer', 'quilted'], maxi: ['maxi'], midi: ['midi'],
  mini: ['mini'], floral: ['floral'], striped: ['stripe'], checked: ['check'], tailored: ['tailored', 'suit'],
  stretch: ['stretch'], 'short sleeve': ['short sleeve', 'short-sleeve'], 'long sleeve': ['long sleeve', 'long-sleeve'],
  formal: ['formal', 'smart', 'suit', 'tailored'], dinner: ['dinner'],
};
const STYLE_ALIASES = { cords: 'corduroy', cord: 'corduroy', 'wide-leg': 'wide leg', 'high waist': 'high waisted', 'high-waisted': 'high waisted', flares: 'flared', flare: 'flared', smart: 'formal', stripy: 'striped', stripes: 'striped' };
// These describe the look but shops often leave them out of product names: they rank results, they don't filter them.
export const SOFT_STYLES = new Set(['formal', 'tailored', 'stretch', 'slim', 'straight', 'relaxed', 'tapered', 'oversized']);

// Brands: when one is named, results must be that brand (from the product name, the shop's brand
// field, or the address). Brand -> the ways people write it (lower case).
export const BRANDS = {
  'Nike': ['nike', 'nike sb', 'nike acg'], 'Jordan': ['air jordan', 'jordan'], 'Adidas': ['adidas', 'adidas originals'],
  'New Balance': ['new balance'], 'Puma': ['puma'], 'Reebok': ['reebok'], 'Asics': ['asics'], 'Vans': ['vans'],
  'Converse': ['converse'], 'Salomon': ['salomon'], 'Hoka': ['hoka', 'hoka one one'], 'On': ['on running', 'on cloud'],
  'Under Armour': ['under armour', 'under armor'], 'Saucony': ['saucony'], 'Brooks': ['brooks running'],
  'The North Face': ['the north face', 'north face', 'tnf'], 'Patagonia': ['patagonia'], "Arc'teryx": ["arc'teryx", 'arcteryx', 'arc teryx'],
  'Columbia': ['columbia'], 'Canada Goose': ['canada goose'], 'Moncler': ['moncler'], 'Berghaus': ['berghaus'],
  'Rab': ['rab'], 'Montane': ['montane'], 'Helly Hansen': ['helly hansen'], 'Napapijri': ['napapijri'],
  'Stone Island': ['stone island'], 'C.P. Company': ['c.p. company', 'cp company', 'c.p company'], 'Ralph Lauren': ['polo ralph lauren', 'ralph lauren'],
  'Tommy Hilfiger': ['tommy hilfiger', 'tommy jeans'], 'Calvin Klein': ['calvin klein'], 'Hugo Boss': ['hugo boss', 'boss'],
  'Lacoste': ['lacoste'], 'Fred Perry': ['fred perry'], "Levi's": ["levi's", 'levis', 'levi'], 'Carhartt': ['carhartt wip', 'carhartt'],
  'Dickies': ['dickies'], 'Champion': ['champion'], 'Fila': ['fila'], 'Ellesse': ['ellesse'], 'Kappa': ['kappa'],
  'Umbro': ['umbro'], 'Barbour': ['barbour'], 'Timberland': ['timberland', 'timbs'], 'Dr. Martens': ['dr martens', 'dr. martens', 'doc martens'],
  'UGG': ['ugg', 'uggs'], 'Birkenstock': ['birkenstock', 'birkenstocks'], 'Crocs': ['crocs'], 'Gymshark': ['gymshark'],
  'Lululemon': ['lululemon'], 'Alo': ['alo yoga'], 'Stüssy': ['stussy', 'stüssy'], 'Supreme': ['supreme'], 'Palace': ['palace'],
  'Corteiz': ['corteiz', 'crtz'], 'Trapstar': ['trapstar'], 'Represent': ['represent'], 'Fear of God': ['fear of god', 'fog essentials'],
  'Off-White': ['off-white', 'off white'], 'Burberry': ['burberry'], 'Armani': ['emporio armani', 'armani exchange', 'armani', 'ea7'],
  'Diesel': ['diesel'], 'G-Star': ['g-star', 'g star raw', 'g-star raw'], 'Superdry': ['superdry'], 'Hollister': ['hollister'],
  'Abercrombie & Fitch': ['abercrombie', 'abercrombie & fitch'], 'Ted Baker': ['ted baker'], 'Belstaff': ['belstaff'],
  'Lyle & Scott': ['lyle & scott', 'lyle and scott'], 'Farah': ['farah'], 'Kangol': ['kangol'], 'New Era': ['new era'],
  'Oakley': ['oakley'], 'Quiksilver': ['quiksilver'], 'Billabong': ['billabong'], 'Rip Curl': ['rip curl'], 'Volcom': ['volcom'],
  'Kith': ['kith'], 'Aimé Leon Dore': ['aime leon dore', 'aimé leon dore', 'ald'], 'Skims': ['skims'], 'Good American': ['good american'],
  'Pangaia': ['pangaia'], 'Gant': ['gant'], 'Hackett': ['hackett'], 'Ma.Strum': ['ma.strum', 'mastrum'], 'Weekend Offender': ['weekend offender'],
  'Pretty Green': ['pretty green'], 'Sunspel': ['sunspel'], 'Finisterre': ['finisterre'], 'Spyder': ['spyder'],
  // ski and snowboard
  '66°North': ['66°north', '66 north', '66north', '66° north'], 'Adidas Terrex': ['adidas terrex', 'terrex'], 'Airblaster': ['airblaster'],
  'Anon': ['anon'], 'Analog': ['analog'], 'Armada': ['armada'], 'Arbor': ['arbor'], 'Atomic': ['atomic'], 'Aztech Mountain': ['aztech mountain', 'aztech'],
  'Bataleon': ['bataleon'], 'Black Diamond': ['black diamond'], 'Bogner': ['bogner'], 'Bonfire': ['bonfire'], 'Burton': ['burton'],
  'Colmar': ['colmar'], 'Colourwear': ['colour wear', 'colourwear'], 'Cordova': ['cordova'], 'Dainese': ['dainese'], 'Dare 2b': ['dare 2b', 'dare2b', 'dare to be'],
  'Descente': ['descente'], 'Dior': ['dior'], 'Dope': ['dope snow', 'dope'], 'DC': ['dc shoes', 'dc'], 'Fendi': ['fendi'], 'Falke': ['falke'],
  'Flylow': ['flylow'], 'Fusalp': ['fusalp'], 'Goldbergh': ['goldbergh'], 'Goldwin': ['goldwin'], 'Haglöfs': ['haglöfs', 'haglofs'], 'Halti': ['halti'],
  'Henri Duvillard': ['henri duvillard'], 'Hestra': ['hestra'], 'Holden': ['holden'], 'Icebreaker': ['icebreaker'], 'Icepeak': ['icepeak'],
  'J.Lindeberg': ['j.lindeberg', 'j lindeberg', 'jlindeberg', 'lindeberg'], 'Jack Wolfskin': ['jack wolfskin'], 'Jones': ['jones snowboards', 'jones'],
  'Karbon': ['karbon'], 'Killtec': ['killtec'], 'Kjus': ['kjus'], 'La Sportiva': ['la sportiva'], 'Lafuma': ['lafuma'], 'L1': ['l1 premium goods', 'l1'],
  'Lib Tech': ['lib tech', 'libtech'], 'Line': ['line skis', 'line'], 'Luhta': ['luhta'], 'Mackage': ['mackage'], 'Maloja': ['maloja'], 'Mammut': ['mammut'],
  'Marmot': ['marmot'], 'Mons Royale': ['mons royale'], 'Montec': ['montec'], 'Mountain Equipment': ['mountain equipment'], 'Mountain Force': ['mountain force'],
  'Mountain Hardwear': ['mountain hardwear'], 'Mountain Warehouse': ['mountain warehouse'], 'Nikita': ['nikita'], 'Nitro': ['nitro snowboards', 'nitro'],
  'Never Summer': ['never summer'], 'Norrøna': ['norrøna', 'norrona'], 'Odlo': ['odlo'], "O'Neill": ["o'neill", 'oneill', 'o neill'], 'Obermeyer': ['obermeyer'],
  'Ortovox': ['ortovox'], 'Outdoor Research': ['outdoor research'], 'Peak Performance': ['peak performance'], 'Perfect Moment': ['perfect moment'],
  'Phenix': ['phenix'], 'Picture': ['picture organic clothing', 'picture organic', 'picture'], 'Planks': ['planks'], 'Poivre Blanc': ['poivre blanc'],
  'Prada': ['prada'], 'Protest': ['protest'], 'Ride': ['ride snowboards', 'ride'], 'Rossignol': ['rossignol'], 'Roxy': ['roxy'], 'Schöffel': ['schöffel', 'schoffel'],
  'Scott': ['scott sports', 'scott'], 'Smartwool': ['smartwool'], 'Sportalm': ['sportalm'], 'Stance': ['stance'], 'Stio': ['stio'], 'Strafe': ['strafe'],
  'Sunice': ['sunice'], 'Sweet Protection': ['sweet protection'], 'Swany': ['swany'], 'Therm-ic': ['therm-ic', 'thermic'], 'ThirtyTwo': ['thirtytwo', 'thirty two', '32 snowboarding'],
  'Toni Sailer': ['toni sailer'], 'Trespass': ['trespass'], 'Trew': ['trew gear', 'trew'], 'Trashbags': ['trashbags'], 'Vaude': ['vaude'], 'Vuarnet': ['vuarnet'],
  'Westbeach': ['westbeach'], 'Wedze': ['wedze'], 'X-Bionic': ['x-bionic', 'x bionic'], 'Siroko': ['siroko'], 'OOSC': ['oosc'], '686': ['686'],
};
const AMBIGUOUS_BRANDS = new Set(['palace', 'supreme', 'champion', 'represent', 'boss', 'ald', 'rab', 'columbia', 'diesel',
  'anon', 'analog', 'atomic', 'arbor', 'bonfire', 'dope', 'dc', 'holden', 'jones', 'l1', 'nitro', 'picture', 'planks', 'protest',
  'stance', 'strafe', 'trew', 'phenix', 'nikita', 'cordova', '686', 'terrex', 'line', 'ride', 'scott', 'roxy', 'jones', 'kappa', 'stio', 'swany']);
const BRAND_ALIASES =Object.entries(BRANDS).flatMap(([b, as]) => as.map(a => [a, b])).sort((x, y) => y[0].length - x[0].length);
export const brandPattern = alias => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\.\s?/g, '\\.?\\s?').replace(/ /g, '[- ]?').replace(/'/g, "'?").replace(/&/g, '(?:&|and)');
export const brandRegex = brand => new RegExp(`(^|[^a-z])(${(BRANDS[brand] || [brand.toLowerCase()]).map(brandPattern).join('|')})($|[^a-z])`, 'i');

const STOP = new Set(('i im id would like want wanted need looking look for find get buy buying some a an the pair pairs of one two please ' +
  'from in at on with and or to my me shop shops store online uk english british england cheap new nice good decent ' +
  'size sized waist leg length under below less than no more max maximum spend budget up around about pounds quid gbp ' +
  'mens men womens women ladies lady male female gents his her him them it that this which is are be can could should ' +
  'us usa america american canada canadian australia australian aussie zealand kiwi ireland irish britain scotland wales ' +
  'dollars dollar bucks euros euro usd cad aud nzd eur').split(' '));

// Money in any of the shop countries' currencies: £40, $40, US$40, A$40, NZ$40, C$40, €40 (text is lower-cased).
const CUR = '(?:£|€|(?:us|ca|c|au|a|nz)?\\$)';
const CUR_WORD = '(?:pounds|quid|gbp|dollars?|bucks|usd|cad|aud|nzd|euros?|eur)';

export function parseRequest(text) {
  const raw = String(text || '').trim().slice(0, 300);
  let t = ' ' + raw.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ') + ' ';
  // country: only when the request names one ("jeans from US shops"); otherwise the shopper's chosen country is used
  const out = { raw, country: countryInText(raw), brand: null, model: null, colour: null, item: null, keyword: null, keywordSearch: null, modifiers: [], styles: [], size: null, maxPrice: null, minPrice: null, gender: null, extras: [] };

  // price (in the search country's currency; the symbol typed isn't converted)
  const P = '(\\d+(?:,\\d{3})*(?:\\.\\d{1,2})?)';
  const num = s => +s.replace(/,/g, '');
  let m = t.match(new RegExp(`between\\s*${CUR}?\\s*${P}\\s*(?:and|-|to)\\s*${CUR}?\\s*${P}`)) || t.match(new RegExp(`${CUR}\\s*${P}\\s*(?:-|to)\\s*${CUR}?\\s*${P}`));
  if (m) { out.minPrice = num(m[1]); out.maxPrice = num(m[2]); }
  else {
    m = t.match(new RegExp(`(?:under|below|less than|no more than|not more than|max(?:imum)?(?: of)?|up to|within|budget(?: of| is)?|spend(?: no more than| up to| at most| max)?|at most|<)\\s*${CUR}\\s*${P}`))
      || t.match(new RegExp(`(?:under|below|less than|no more than|max(?:imum)?|up to|budget(?: of)?|at most)\\s*${P}\\s*(?:${CUR_WORD}|${CUR})?`))
      || t.match(new RegExp(`${CUR}\\s*${P}`))
      || t.match(new RegExp(`${P}\\s*${CUR_WORD}\\b`));
    if (m) out.maxPrice = num(m[1]);
    m = t.match(new RegExp(`(?:over|above|more than|at least|from)\\s*${CUR}\\s*${P}`));
    if (m && num(m[1]) !== out.maxPrice) out.minPrice = num(m[1]);
  }

  // brand (taken out first, so "Stone Island" isn't the colour stone and "New Balance" isn't "new")
  for (const [alias, brand] of BRAND_ALIASES) {
    // "palace" / "supreme" / "champion" / "represent" / "on" are ordinary words too: only with capitals or a clothing word nearby
    const re = new RegExp(`(^|[^a-z])${brandPattern(alias)}(?=$|[^a-z])`, 'i');
    if (!re.test(t)) continue;
    // ordinary words too ("a supreme hoodie", "boss"): only when written with a capital, or first in the request
    if (AMBIGUOUS_BRANDS.has(alias)) {
      const at = raw.search(new RegExp(`(^|[^a-z])${brandPattern(alias)}(?=$|[^a-z])`, 'i'));
      const word = raw.slice(at).replace(/^[^a-z]*/i, '');
      if (at > 0 && !/^[A-Z]/.test(word)) continue;
    }
    out.brand = brand;
    // model number right after the brand: "New Balance 550", "Asics Gel 1130", "Levi's 501"
    const mdl = t.match(new RegExp(`(?:^|[^a-z])${brandPattern(alias)}\\s+((?:[a-z]{1,4}\\s)?\\d{3,4}[a-z]?\\d?)(?=$|[^a-z0-9])`, 'i'));
    if (mdl) { out.model = mdl[1].trim(); t = t.replace(mdl[1], ' '); }
    t = t.replace(re, '$1 ');
    break;
  }

  // gender
  if (/\b(women|womens|women's|ladies|lady's|female|her|girlfriend|wife|mum)\b/.test(t)) out.gender = 'women';
  else if (/\b(men|mens|men's|male|gents|him|boyfriend|husband|dad)\b/.test(t)) out.gender = 'men';

  // colour (two-word first)
  for (const c of [...COLOURS].sort((a, b) => b.length - a.length)) {
    if (new RegExp(`\\b${c}\\b`).test(t)) { out.colour = COLOUR_ALIASES[c] || c; break; }
  }

  // item (longest phrase first)
  let rest = t;
  for (const w of Object.keys(ITEM_WORDS).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`\\b${w.replace('-', '[- ]?')}\\b`);
    if (re.test(t)) { out.item = ITEM_WORDS[w]; rest = rest.replace(re, ' '); break; }
  }

  // style words
  const styleKeys = [...new Set([...Object.keys(STYLES), ...Object.keys(STYLE_ALIASES)])].sort((a, b) => b.length - a.length);
  for (const s of styleKeys) {
    const re = new RegExp(`\\b${s.replace(/[- ]/g, '[- ]?')}s?\\b`);
    if (re.test(rest)) {
      const key = STYLE_ALIASES[s] || s;
      // "cargo trousers": cargo is part of the item words already, still fine to require
      if (!out.styles.includes(key)) out.styles.push(key);
      rest = rest.replace(re, ' ');
    }
  }
  // "denim" on its own means jeans; don't also require it as a style then
  if (out.item === 'jeans') out.styles = out.styles.filter(s => s !== 'denim');
  if (out.item === 'chinos' || out.item === 'trousers') out.styles = out.styles.filter(s => s !== 'cargo' || /\bcargo\b/.test(t));

  // size
  m = t.match(/(\d{2})\s*(?:"|''|inch(?:es)?|in)?\s*waist/) || t.match(/waist(?: size)?(?: of)?\s*(\d{2})/) || t.match(/\bw\s?(\d{2})\b/);
  if (m) out.size = { kind: 'waist', value: +m[1] };
  if (!out.size) {
    m = t.match(/\bsize\s*(xxs|xs|s|m|l|xl|xxl|2xl|3xl|4xl|small|medium|large|extra large|x-large)\b/)
      || t.match(/\b(xxs|xs|xl|xxl|2xl|3xl|4xl|small|medium|large|extra large|x-large)\b/);
    if (m) {
      const map = { s: 'S', m: 'M', l: 'L', small: 'S', medium: 'M', large: 'L', 'extra large': 'XL', 'x-large': 'XL', '2xl': 'XXL' };
      out.size = { kind: 'letter', value: map[m[1]] || m[1].toUpperCase() };
    }
  }
  if (!out.size) {
    m = t.match(/\b(?:size|uk)\s*(\d{1,2}(?:\.5)?)\b/);
    if (m) {
      const n = +m[1];
      const legwear = ['trousers', 'jeans', 'chinos', 'shorts'].includes(out.item);
      out.size = legwear && n >= 26 && out.gender !== 'women' ? { kind: 'waist', value: n } : { kind: 'number', value: n };
    }
  }

  // Words left over once item, colour, style, size and price are taken out
  const words = rest.replace(/£?\d+(\.\d+)?/g, ' ').replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)
    && !COLOURS.includes(w) && !/^(xx?s|xx?l|small|medium|large|inch|inches)$/.test(w));
  if (!out.item) {
    // Unknown item: use the last meaningful word as what to look for ("kilt"). Shops are searched
    // with the word as typed ("kilts"); products are matched on its singular.
    if (words.length) {
      const w = words.pop();
      out.keywordSearch = w;
      out.keyword = w.replace(/(?<=[^s])s$/, '');
    }
  }
  // Describing words we don't know ("golf trousers", "walking boots"): typed into the shop search too,
  // and used to rank, so they aren't thrown away.
  out.modifiers = words.filter(w => !/^(english|british|england|fit|style|type|kind|really|very|quite|something|anything|wear|wearing)$/.test(w)).slice(-2);

  // Waist sizes in inches are menswear sizing in UK shops.
  if (!out.gender && out.size?.kind === 'waist') { out.gender = 'men'; out.genderGuessed = true; }

  if (out.country) out.extras.push(`${COUNTRIES[out.country].short} shops`);
  return out;
}

// The phrases shops in the search's country use for the item ("pants" in the US, "salopettes" in the UK).
export function itemTerms(req) {
  if (!req.item) return [req.keywordSearch || req.keyword || ''];
  return LOCAL_TERMS[req.country]?.[req.item] || SEARCH_AS[req.item] || [req.item];
}

// The words to type into a shop's own search box.
export function searchText(req, { gender = true, term } = {}) {
  const g = gender === true ? req.gender : gender || null;
  return [
    g === 'men' ? 'mens' : g === 'women' ? 'womens' : '',
    req.brand, req.model,
    req.colour,
    ...(req.styles || []).filter(s => !SOFT_STYLES.has(s)),
    ...(req.modifiers || []),
    term || itemTerms(req)[0],
  ].filter(Boolean).join(' ');
}

// Every search to run at one shop. When the shopper didn't say men's or women's, the shop is searched
// for both, so one side doesn't crowd the other out of the first page of results.
// shop.sells ('men'|'women') = the shop only sells one side, so no need to split.
export function searchQueries(req, { shop = {}, splitGender = true, gender = true } = {}) {
  const terms = itemTerms(req);
  const sides = !gender ? [null]
    : req.gender ? [req.gender]
    : shop.sells || !splitGender ? [null]
    : ['men', 'women'];
  const out = [];
  for (const term of terms) for (const side of sides) {
    out.push({ q: searchText(req, { gender: side || false, term }), gender: side });
  }
  return out;
}

// Which country a search is for: the one named in the request ("from US shops"), else the shopper's
// chosen country (country picker / saved search), else the UK.
export function withCountry(parsed, chosen) {
  parsed.country = parsed.country || validCountry(chosen) || DEFAULT_COUNTRY;
  return parsed;
}

export function hasSomethingToFind(req) {
  return !!(req.item || req.keyword || req.colour || req.brand);
}

export function describeSize(size) {
  if (!size) return null;
  if (size.kind === 'waist') return `${size.value}" waist`;
  if (size.kind === 'letter') return `Size ${size.value}`;
  return `Size ${size.value}`;
}
