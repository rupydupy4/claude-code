// The big brands' own websites, per country: when a shopper searches for a brand ("Nike hoodie"),
// tapping a product opens the brand's own site searched for that product. Shops don't give the brand's
// exact product page, and many items they sell (collaborations, shop-only colours, older stock) aren't on
// the brand's site at all, so a search on the brand's site is what reliably works.
// {q} = the product name. A country that's missing = no link there (the card just goes to the shop).
// Checked 2026-12-01; some brand sites block automated checks, so those use their standard search address.
const S = {
  'Nike': { GB: 'https://www.nike.com/gb/w?q={q}', US: 'https://www.nike.com/w?q={q}', CA: 'https://www.nike.com/ca/w?q={q}', AU: 'https://www.nike.com/au/w?q={q}', IE: 'https://www.nike.com/ie/w?q={q}' },
  'Adidas': { GB: 'https://www.adidas.co.uk/search?q={q}', US: 'https://www.adidas.com/us/search?q={q}', CA: 'https://www.adidas.ca/en/search?q={q}', AU: 'https://www.adidas.com.au/search?q={q}', NZ: 'https://www.adidas.co.nz/search?q={q}', IE: 'https://www.adidas.ie/search?q={q}' },
  'New Balance': { GB: 'https://www.newbalance.co.uk/search/?q={q}', US: 'https://www.newbalance.com/search/?q={q}', CA: 'https://www.newbalance.ca/en_ca/search/?q={q}', AU: 'https://www.newbalance.com.au/search?q={q}', NZ: 'https://www.newbalance.co.nz/search?q={q}', IE: 'https://www.newbalance.ie/en/search/?q={q}' },
  'Puma': { GB: 'https://uk.puma.com/uk/en/search?q={q}', US: 'https://us.puma.com/us/en/search?q={q}', CA: 'https://ca.puma.com/ca/en/search?q={q}', AU: 'https://au.puma.com/au/en/search?q={q}', NZ: 'https://nz.puma.com/nz/en/search?q={q}' },
  'Converse': { GB: 'https://www.converse.com/uk/search?q={q}', US: 'https://www.converse.com/shop/search?q={q}' },
  'Vans': { GB: 'https://www.vans.com/en-gb/search?q={q}', US: 'https://www.vans.com/en-us/search?q={q}' },
  'Asics': { GB: 'https://www.asics.com/gb/en-gb/search/?q={q}', US: 'https://www.asics.com/us/en-us/search/?q={q}' },
  'Hoka': { GB: 'https://www.hoka.com/en/gb/search/?q={q}', US: 'https://www.hoka.com/en/us/search/?q={q}' },
  'Salomon': { GB: 'https://www.salomon.com/en-gb/s?q={q}', US: 'https://www.salomon.com/en-us/s?q={q}' },
  'Under Armour': { GB: 'https://www.underarmour.co.uk/en-gb/search?q={q}', US: 'https://www.underarmour.com/en-us/search?q={q}' },
  'The North Face': { GB: 'https://www.thenorthface.com/en-gb/search?q={q}', IE: 'https://www.thenorthface.com/en-ie/search?q={q}', US: 'https://www.thenorthface.com/en-us/search?q={q}', CA: 'https://www.thenorthface.com/en-ca/search?q={q}', AU: 'https://www.thenorthface.com.au/search?q={q}', NZ: 'https://www.thenorthface.co.nz/search?q={q}' },
  'Patagonia': { GB: 'https://eu.patagonia.com/gb/en/search/?q={q}', IE: 'https://eu.patagonia.com/ie/en/search/?q={q}', US: 'https://www.patagonia.com/search/?q={q}' },
  "Arc'teryx": { GB: 'https://arcteryx.com/gb/en/search?q={q}', US: 'https://arcteryx.com/us/en/search?q={q}', CA: 'https://arcteryx.com/ca/en/search?q={q}', AU: 'https://arcteryx.com/au/en/search?q={q}', NZ: 'https://arcteryx.com/nz/en/search?q={q}', IE: 'https://arcteryx.com/ie/en/search?q={q}' },
  'Columbia': { GB: 'https://www.columbiasportswear.co.uk/search?q={q}', US: 'https://www.columbia.com/search?q={q}' },
  'Timberland': { GB: 'https://www.timberland.com/en-gb/search?q={q}', US: 'https://www.timberland.com/en-us/search?q={q}' },
  'Dr. Martens': { GB: 'https://www.drmartens.com/uk/en_gb/search?text={q}', US: 'https://www.drmartens.com/us/en/search?text={q}' },
  'UGG': { GB: 'https://www.ugg.com/uk/search/?q={q}', US: 'https://www.ugg.com/search?q={q}' },
  'Stone Island': { GB: 'https://www.stoneisland.com/en-gb/search/?q={q}', US: 'https://www.stoneisland.com/en-us/search/?q={q}' },
  'Moncler': { GB: 'https://www.moncler.com/en-gb/search?q={q}', US: 'https://www.moncler.com/en-us/search?q={q}' },
  'Ralph Lauren': { GB: 'https://www.ralphlauren.co.uk/search?q={q}', IE: 'https://www.ralphlauren.ie/search?q={q}', US: 'https://www.ralphlauren.com/search?q={q}', CA: 'https://www.ralphlauren.ca/search?q={q}', AU: 'https://www.ralphlauren.com.au/search?q={q}' },
  'Hugo Boss': { GB: 'https://www.hugoboss.com/uk/search?q={q}', US: 'https://www.hugoboss.com/us/search?q={q}' },
  'Calvin Klein': { GB: 'https://www.calvinklein.co.uk/search?searchTerm={q}', US: 'https://www.calvinklein.us/en/search?q={q}' },
  'Tommy Hilfiger': { GB: 'https://uk.tommy.com/search?searchTerm={q}', US: 'https://usa.tommy.com/en/search?q={q}' },
  "Levi's": { GB: 'https://www.levi.com/GB/en_GB/search/{q}', US: 'https://www.levi.com/US/en_US/search/{q}', CA: 'https://www.levi.com/CA/en_CA/search/{q}', AU: 'https://levis.com.au/search?q={q}', NZ: 'https://levis.co.nz/search?q={q}' },
  'Carhartt': { GB: 'https://www.carhartt-wip.com/en-gb/en/search?q={q}' },
  'Barbour': { GB: 'https://www.barbour.com/gb/search?q={q}', US: 'https://www.barbour.com/us/search?q={q}' },
  'Fred Perry': { GB: 'https://www.fredperry.com/search?q={q}' },
};
S['Jordan'] = S['Nike'];

// Brands whose sites (and stockists) don't let apps search them: when a search for one of these finds
// nothing, the shopper gets a button to the brand's own site instead of a bare "no matches".
const HOME = {
  'Dope': 'https://www.dopesnow.com', 'Helly Hansen': 'https://www.hellyhansen.com', 'Rossignol': 'https://www.rossignol.com',
  'Peak Performance': 'https://www.peakperformance.com', 'Norrøna': 'https://www.norrona.com', 'Haglöfs': 'https://www.haglofs.com',
  'Mammut': 'https://www.mammut.com', 'Kjus': 'https://www.kjus.com', 'Colmar': 'https://www.colmar.com', 'Montec': 'https://www.montecwear.com',
  'Rab': 'https://rab.equipment', 'Dare 2b': 'https://www.dare2b.com', 'Trespass': 'https://www.trespass.com',
  'Mountain Warehouse': 'https://www.mountainwarehouse.com', 'Siroko': 'https://www.siroko.com', 'Icepeak': 'https://www.icepeak.com',
  'Perfect Moment': 'https://www.perfectmoment.com', 'Bogner': 'https://www.bogner.com', 'Poivre Blanc': 'https://www.poivreblanc.com',
  'Protest': 'https://www.protest.eu', 'Odlo': 'https://www.odlo.com', 'Vaude': 'https://www.vaude.com', 'Ortovox': 'https://www.ortovox.com',
  'Marmot': 'https://www.marmot.com', 'Scott': 'https://www.scott-sports.com', 'Sweet Protection': 'https://www.sweetprotection.com',
  'Oakley': 'https://www.oakley.com', 'Mountain Hardwear': 'https://www.mountainhardwear.com', 'Icebreaker': 'https://www.icebreaker.com',
  'Descente': 'https://www.descente.com', 'Colourwear': 'https://www.colourwear.com', 'Airblaster': 'https://airblaster.com',
  'Henri Duvillard': 'https://www.henri-duvillard.com', 'La Sportiva': 'https://www.lasportiva.com', 'Lafuma': 'https://www.lafuma.com',
  'Luhta': 'https://www.luhta.com', 'Maloja': 'https://www.maloja.de', 'Hestra': 'https://hestragloves.com', 'Dainese': 'https://www.dainese.com',
  'Mountain Force': 'https://www.mountainforce.com', 'Wedze': 'https://www.decathlon.co.uk', 'Swany': 'https://www.swany.com', 'Therm-ic': 'https://www.therm-ic.com', 'Falke': 'https://www.falke.com',
  'Stance': 'https://www.stance.com', 'Kappa': 'https://www.kappa.com', 'Dior': 'https://www.dior.com', 'Fendi': 'https://www.fendi.com',
  'Prada': 'https://www.prada.com', 'Bonfire': 'https://www.bonfiresnow.com',
  'Analog': 'https://www.burton.com', 'Line': 'https://lineskis.com', 'Ride': 'https://www.ridesnowboards.com', 'Nikita': 'https://www.nikitaclothing.com',
  // brands whose own shops ShopScout searches, but only in some countries (US / Canada / Ireland)
  'Black Diamond': 'https://www.blackdiamondequipment.com', 'Flylow': 'https://www.flylowgear.com', 'Karbon': 'https://www.karbon.com',
  'Mackage': 'https://www.mackage.com', 'Mons Royale': 'https://www.monsroyale.com', 'Outdoor Research': 'https://www.outdoorresearch.com',
  'Smartwool': 'https://www.smartwool.com', 'Spyder': 'https://www.spyder.com', 'Stio': 'https://www.stio.com', 'Strafe': 'https://www.strafeouterwear.com',
  'Sunice': 'https://www.sunice.com', 'ThirtyTwo': 'https://www.thirtytwo.com', 'Halti': 'https://www.halti.com', 'Killtec': 'https://www.killtec.de',
  'Sportalm': 'https://www.sportalm.at', "O'Neill": 'https://www.oneill.com', 'Never Summer': 'https://www.neversummer.com',
  'Lib Tech': 'https://www.lib-tech.com', 'Bataleon': 'https://www.bataleon.com', 'Anon': 'https://www.anonoptics.com', 'Burton': 'https://www.burton.com',
  'Holden': 'https://www.holdenouterwear.com', 'Jones': 'https://www.jonessnowboards.com', 'Quiksilver': 'https://www.quiksilver.com', 'DC': 'https://www.dcshoes.com',
};

// The brand's own site for a search that found nothing: its search (when we know it) or its home page.
export function brandHome(brand, country, words = '') {
  const tpl = S[brand]?.[country || 'GB'];
  if (tpl) { const url = tpl.replace('{q}', encodeURIComponent(words || brand)); return { url, site: site(url) }; }
  if (HOME[brand]) return { url: HOME[brand], site: site(HOME[brand]) };
  return null;
}

// "Nike Sportswear Tech Fleece Hoodie - Black/White [DQ1234]" -> "Sportswear Tech Fleece Hoodie"
function productWords(title, brandRe) {
  let t = String(title || '').replace(brandRe, ' ');
  t = t.split(/\s[-–|]\s/)[0];                      // colour after " - " / " | "
  t = t.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')       // [Black] (UK size)
    .replace(/\b(mens|men's|womens|women's|unisex|x)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  return t || String(title || '');
}

const site = url => new URL(url).hostname.replace(/^(www|uk|us|ca|au|nz|eu|usa)\./, '');

// The brand's own site, searched for this product: { url, site: 'nike.com' } or null.
export function brandLink(brand, title, country, brandRe) {
  const tpl = S[brand]?.[country || 'GB'];
  if (!tpl) return null;
  const words = productWords(title, brandRe);
  const url = tpl.replace('{q}', encodeURIComponent(words));
  return { url, site: site(url) };
}
export const hasBrandSite = brand => !!S[brand];
