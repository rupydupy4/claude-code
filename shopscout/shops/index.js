// The built-in shops. Shops can also be switched off or added from the admin dashboard
// (see registry.js); those choices are saved in data/settings.json, not here.
import { marks } from './marks.js';
import { genericShop } from './generic.js';
import { shopifyShop } from './shopify.js';
import { browserTilesShop } from './browsertiles.js';

const enc = encodeURIComponent;

export const SHOPS = [
  marks,
  genericShop({
    id: 'moss', name: 'Moss', domain: 'moss.co.uk', sells: 'men',
    searchUrl: q => `https://www.moss.co.uk/search?q=${enc(q)}`,
    productLink: /^\/[a-z0-9-]+-\d{9}$/,
  }),
  genericShop({
    id: 'matalan', name: 'Matalan', domain: 'matalan.co.uk',
    searchUrl: q => `https://www.matalan.co.uk/search?q=${enc(q)}`,
    productLink: /^\/p\/[a-z0-9-]+\/[a-z0-9-]+\/\d+\/?$/,
    // Matalan's structured-data photo links are broken; the page's share image works
    fixProduct(p, html) {
      const m = html.match(/<meta[^>]*property="og:image"[^>]*content="([^"]+)"/i);
      if (m) {
        p.image = m[1];
        for (const v of p.variants) v.image = null;
      }
    },
  }),
  genericShop({
    id: 'sportsdirect', name: 'Sports Direct', domain: 'sportsdirect.com',
    searchUrl: q => `https://www.sportsdirect.com/searchresults?descriptionfilter=${enc(q)}`,
    productLink: /^\/[a-z0-9-]+-\d{6}$/,
  }),
  genericShop({
    id: 'superdry', name: 'Superdry', domain: 'superdry.com',
    searchUrl: q => `https://www.superdry.com/search?q=${enc(q)}`,
    productLink: /-\d{6}\.html$/,
  }),
  genericShop({
    id: 'peacocks', name: 'Peacocks', domain: 'peacocks.co.uk',
    searchUrl: q => `https://www.peacocks.co.uk/search?q=${enc(q)}`,
    productLink: /^\/\d{7}-[a-z0-9-]+\.html$/,
  }),
];

// Frasers Group shops share one website system (same as Sports Direct).
const frasers = (id, name, domain) => genericShop({
  id, name, domain,
  searchUrl: q => `https://www.${domain}/searchresults?descriptionfilter=${enc(q)}`,
  productLink: /\/[a-z0-9-]+-\d{6}$/,
});

SHOPS.push(
  frasers('houseoffraser', 'House of Fraser', 'houseoffraser.co.uk'),
  frasers('usc', 'USC', 'usc.co.uk'),
  frasers('jackwills', 'Jack Wills', 'jackwills.com'),
  frasers('flannels', 'Flannels', 'flannels.com'),
  genericShop({
    id: 'barbour', name: 'Barbour', domain: 'barbour.com',
    searchUrl: q => `https://www.barbour.com/gb/search?q=${enc(q)}`,
    productLink: /^\/gb\/[a-z0-9-]+-[A-Z0-9]{8,}\.html$/,
  }),
  genericShop({
    id: 'jackjones', name: 'Jack & Jones', domain: 'jackjones.com', sells: 'men',
    searchUrl: q => `https://www.jackjones.com/en-gb/search?q=${enc(q)}`,
    productLink: /^\/en-gb\/product\/\d+_\d+\/[a-z0-9-]+$/,
    concurrency: 3, maxPages: 6,
  }),
  genericShop({
    id: 'tu', name: "Tu at Sainsbury's", domain: 'tuclothing.sainsburys.co.uk',
    searchUrl: q => `https://www.tuclothing.sainsburys.co.uk/search?text=${enc(q)}`,
    productLink: /^\/product\/tuc\d+$/,
  }),
  genericShop({
    id: 'whistles', name: 'Whistles', domain: 'whistles.com', sells: 'women',
    searchUrl: q => `https://www.whistles.com/search?q=${enc(q)}`,
    productLink: /^\/product\/[a-z0-9-]+-\d+\.html$/,
  }),
  genericShop({
    id: 'hobbs', name: 'Hobbs', domain: 'hobbs.com', sells: 'women',
    searchUrl: q => `https://www.hobbs.com/search?q=${enc(q)}`,
    productLink: /^\/product\/[a-z0-9-]+\/[A-Z0-9-]+\.html$/,
  }),
  genericShop({
    id: 'phaseeight', name: 'Phase Eight', domain: 'phase-eight.com', sells: 'women',
    searchUrl: q => `https://www.phase-eight.com/search?q=${enc(q)}`,
    productLink: /^\/product\/[a-z0-9-]+-\d+\.html$/,
  }),
);

// Shops read with the background browser (they build their results inside the browser).
// Set SHOPSCOUT_NO_BROWSER=1 to leave these out.
if (!process.env.SHOPSCOUT_NO_BROWSER) {
  SHOPS.push(
    shopifyShop({
      id: 'crew', name: 'Crew Clothing', domain: 'crewclothing.co.uk',
      searchUrl: q => `https://www.crewclothing.co.uk/search?q=${enc(q)}&type=product`,
    }),
    shopifyShop({
      id: 'lyleandscott', name: 'Lyle & Scott', domain: 'lyleandscott.com', sells: 'men', countries: ['GB', 'IE'],
      searchUrl: q => `https://www.lyleandscott.com/search?q=${enc(q)}&type=product`,
    }),
    shopifyShop({
      id: 'farah', name: 'Farah', domain: 'farah.co.uk', countries: ['GB', 'IE'],
      searchUrl: q => `https://www.farah.co.uk/search?q=${enc(q)}&type=product`,
    }),
    shopifyShop({
      id: 'tmlewin', name: 'T.M. Lewin', domain: 'tmlewin.co.uk',
      searchUrl: q => `https://www.tmlewin.co.uk/search?q=${enc(q)}&type=product`,
    }),
    shopifyShop({
      // the country is chosen by the reader (cookie / the shop's country menu), not in the address
      id: 'tedbaker', name: 'Ted Baker', domain: 'tedbaker.com', countries: ['GB', 'US'],
      searchUrl: q => `https://www.tedbaker.com/search?q=${enc(q)}&type=product`,
    }),
    browserTilesShop({
      id: 'charlestyrwhitt', name: 'Charles Tyrwhitt', domain: 'charlestyrwhitt.com',
      searchUrl: q => `https://www.charlestyrwhitt.com/uk/search?q=${enc(q)}`,
      productLink: /^\/uk\/[a-z0-9-]+\/[A-Z0-9]{6,}\.html$/,
    }),
  );

  // Shops outside the UK (all Shopify; each checked live 2026-12-01 to show the right country's prices).
  // [id, name, domain, countries, extra]
  const GLOBAL = [
    // United States
    ['allbirds-us', 'Allbirds', 'www.allbirds.com', ['US']],
    ['kith', 'Kith', 'kith.com', ['US', 'CA']],
    ['aimeleondore', 'Aimé Leon Dore', 'www.aimeleondore.com', ['US']],
    ['taylorstitch', 'Taylor Stitch', 'www.taylorstitch.com', ['US'], { sells: 'men' }],
    ['outerknown', 'Outerknown', 'www.outerknown.com', ['US']],
    ['cotopaxi', 'Cotopaxi', 'www.cotopaxi.com', ['US']],
    ['faherty', 'Faherty', 'fahertybrand.com', ['US']],
    ['stussy', 'Stüssy', 'www.stussy.com', ['US']],
    ['marinelayer', 'Marine Layer', 'www.marinelayer.com', ['US']],
    ['psychobunny', 'Psycho Bunny', 'www.psychobunny.com', ['US'], { sells: 'men' }],
    ['represent', 'Represent', 'www.representclo.com', ['US']],
    ['princesspolly-us', 'Princess Polly', 'us.princesspolly.com', ['US'], { sells: 'women' }],
    ['goodamerican', 'Good American', 'www.goodamerican.com', ['US'], { sells: 'women' }],
    // Canada
    ['frankandoak', 'Frank And Oak', 'www.frankandoak.com', ['CA']],
    ['kotn', 'Kotn', 'kotn.com', ['CA']],
    ['duer', 'Duer', 'duer.com', ['CA'], { path: '/en-ca' }], // its Canadian store has its own address
    ['allbirds-ca', 'Allbirds', 'www.allbirds.ca', ['CA']],
    // Australia
    ['culturekings', 'Culture Kings', 'www.culturekings.com.au', ['AU']],
    ['princesspolly-au', 'Princess Polly', 'www.princesspolly.com.au', ['AU'], { sells: 'women' }],
    ['universalstore', 'Universal Store', 'www.universalstore.com', ['AU']],
    ['allbirds-au', 'Allbirds', 'www.allbirds.com.au', ['AU']],
    ['beginningboutique', 'Beginning Boutique', 'www.beginningboutique.com.au', ['AU'], { sells: 'women' }],
    // New Zealand
    ['huffer', 'Huffer', 'www.huffer.co.nz', ['NZ']],
    ['kowtow', 'Kowtow', 'nz.kowtowclothing.com', ['NZ']],
    ['ruby', 'Ruby', 'www.rubynz.com', ['NZ'], { sells: 'women' }],
    // Ireland (euro)
    ['pangaia', 'Pangaia', 'pangaia.com', ['IE']],
  ];
  for (const [id, name, host, countries, { path = '', ...extra } = {}] of GLOBAL) {
    SHOPS.push(shopifyShop({ id, name, domain: host.replace(/^(www|us|nz)\./, ''), countries, ...extra,
      searchUrl: q => `https://${host}${path}/search?q=${enc(q)}&type=product` }));
  }
}

// Shops that refuse automated visits even from a real browser ("Access Denied" / human checks),
// or that can't be read yet. The proper route for these is their affiliate product feeds.
export const BLOCKED = ['ASOS', 'Next', 'John Lewis', 'Very', 'H&M', 'Zara', 'Uniqlo', 'Reiss', 'Gap', "Levi's",
  'boohooMAN', 'Debenhams', 'Burton', 'New Look', 'Hackett', 'Jigsaw', 'River Island', 'Boden', "Lands' End",
  'Mountain Warehouse', 'Regatta'];
