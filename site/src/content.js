// Public website content for vaskmedmeg.no.
// Keep business data here so the UI can later be wired to Firestore/webadmin
// without rewriting the storefront components.
import { DEFAULT_SHOP_PRODUCTS } from '../../shared/shopCatalog.js';

const cdn = 'https://vaskmedmeg.no/cdn/shop';

function formatKr(value) {
  return `${Number(value ?? 0).toLocaleString('nb-NO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kr`;
}

export const company = {
  name: 'vaskmedmeg',
  legalName: 'VASKMEDMEG AS',
  tagline: 'veien til et rent hjem',
  announcement: 'Med riktige produkter og utstyr merker du forskjell med en gang!',
  orgNr: '926 839 640',
  area: 'Norge',
  heroTitle: 'Den enkle veien til et rent hjem',
  heroLead:
    'Smarte rutiner, gode vaskeråd og produkter jeg bruker selv. Jeg hjelper deg til et rent hjem, litt om gangen.',
};

export const contact = {
  phone: '0047 45448281',
  phoneHref: 'tel:+4745448281',
  email: 'ralu@vaskmedmeg.no',
  address: 'Leirdalen 2B, 4619 Mosby, Norge',
  instagram: 'https://www.instagram.com/vaskmedmeg/',
};

export const navItems = [
  { label: 'Start her!', href: '#start' },
  { label: 'Butikk', href: '#butikk' },
  { label: 'Gratis ressurser', href: '#ressurser' },
  { label: 'Vaskebloggen', href: '#blogg' },
  { label: 'Om meg', href: '#om' },
  { label: 'Kontakt', href: '#kontakt' },
];

export const hero = {
  image: '/images/home-kitchen-v2.jpg',
  mobileImage: '/images/home-kitchen-mobile-v2.jpg',
  cta: 'Start med gode vaner',
  secondaryCta: 'Se produktene',
};

export const products = DEFAULT_SHOP_PRODUCTS.map((product) => ({
  ...product,
  price: formatKr(product.price),
  priceValue: Number(product.price ?? 0),
  compareAt: product.compareAt > product.price ? formatKr(product.compareAt) : '',
  compareAtValue: product.compareAt > 0 ? Number(product.compareAt) : null,
}));

export const featuredProduct = products.find((product) => product.featured) ?? products[0];

export const resources = [
  {
    title: 'Månedelige sjekklister',
    type: 'Gratis PDF',
    image: `${cdn}/files/Sjekklister.jpg?v=1741983709&width=720`,
    text: 'Fokusomrader for kjokken, bad, soverom, stue, garderobe og mer.',
  },
  {
    title: 'Ukentlig vaskeplan',
    type: 'Gratis plan',
    image: `${cdn}/articles/ukentlig_plan.jpg?v=1780937736&width=720`,
    text: 'En enkel ukeplan som holder hverdagen i gang uten skippertak.',
  },
  {
    title: 'Startvaner',
    type: 'Guide',
    image: `${cdn}/articles/IMG_0858.jpg?v=1780937633&width=720`,
    text: 'Små rutiner som gjør huset enklere å holde rent hver dag.',
  },
];

export const blogPosts = [
  {
    title: 'Sengen din - slik holder du den ren og frisk',
    date: '8. juni 2026',
    image: `${cdn}/articles/evening-light-on-the-windows.png?v=1780947249&width=720`,
    excerpt:
      'Slik vasker og vedlikeholder du madrass, sengestamme og sengetøy på en enkel og realistisk måte.',
    href: '/blogs/vaskerutiner/sengen-din-slik-holder-du-den-ren-og-frisk-%F0%9F%9B%8F%EF%B8%8F',
  },
  {
    title: 'Vaskefilosofien: Litt og ofte',
    date: '8. mai 2026',
    image: `${cdn}/articles/Raluca_1_ed2876ab-fb89-491f-812e-17c14e473761.jpg?v=1780947585&width=720`,
    excerpt:
      'Det er lettere å holde det rent enn å gjøre rent. Oppdag filosofien som endret hverdagen.',
    href: '/blogs/vaskerutiner/vaskefilosofien-litt-og-ofte-slik-endret-det-livet-mitt',
  },
  {
    title: 'Vindusvask fiesta',
    date: '16. mars 2026',
    image: `${cdn}/articles/IMG_1986_914929e4-b825-46ad-9b31-21afca824389.jpg?v=1782726492&width=720`,
    excerpt:
      'Favorittmusikk, riktig klut og realistisk teknikk for blanke vinduer.',
    href: '/blogs/vaskerutiner/vindusvask-fiesta',
  },
];

export const appPromo = {
  title: 'Gode vaner, rett i lomma.',
  lead:
    'Ta med deg vaskefilosofien inn i hverdagen. Med Vaskmedmeg App får du oversikt over hjemmet, én liten oppgave om gangen.',
  appStoreUrl: 'https://apps.apple.com/app/id6754977872',
  googlePlayUrl: 'https://play.google.com/store/apps/details?id=com.rares.vaskmedmeg',
  points: [
    'Ukentlige planer og daglige gjøremål',
    'Poeng og streaks som motiverer familien',
    'Rom-for-rom oversikt som passer vaskefilosofien',
  ],
  screens: [
    { title: 'Ukeplan', image: '/today.jpg' },
    { title: 'Daglige', image: '/daily.jpg' },
    { title: 'Kalender', image: '/calendar.jpg' },
  ],
};

export const about = {
  title: 'Møtt Ralu, din proff renholder!',
  image: 'https://cdn.shopify.com/s/files/1/0549/6101/2952/files/Untitled_Website_1.jpg?v=1778163413',
  paragraphs: [
    'Jeg er Raluca, vaskedama bak @vaskmedmeg. Jeg har jobbet som renholder i over 15 år og har fagbrev i renhold.',
    'Her deler jeg det som faktisk fungerer i virkeligheten: rutiner, planer, produkter og små vaner som gjør hverdagen lettere.',
    'Målet mitt er enkelt: å være Norges beste ressurs for hjemmevask.',
  ],
};

export const ecosystem = [
  {
    title: 'Butikk',
    text: 'Produkter, pakker, varianter og lager kan styres fra webadmin når nettbutikkmodulen kobles på.',
  },
  {
    title: 'Innhold',
    text: 'Blogg, gratis ressurser og kampanjer bor kunne publiseres uten Shopify.',
  },
  {
    title: 'App',
    text: 'Appen blir en naturlig del av kundereisen, uten at vi endrer mobilappen uten avtale.',
  },
];
