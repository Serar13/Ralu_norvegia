import { useEffect, useMemo, useRef, useState } from 'react';
import { registerSiteUser, signInSiteUser, signOutSiteUser, watchSiteAuth } from './lib/auth.js';
import { createShopOrder, listShopProducts, recordShopEvent } from './lib/shop.js';
import {
  fetchCartQuote,
  fetchPromotions,
  formatCountdownHMS,
  formatKr,
  getProductPromoPrice,
  submitShopCheckout,
} from './lib/shopApi.js';
import { subscribeNewsletter } from './lib/newsletter.js';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { db } from './firebase.js';
import { DEFAULT_SITE_CONFIG } from '../../shared/siteConfig.js';
import {
  initTracking,
  trackPageView,
  trackCtaClick,
  trackNewsletterSignup,
  trackLeadSubmit,
  trackCheckoutStarted,
  trackPurchase,
} from './lib/analytics.js';
import {
  Apple,
  ArrowRight,
  Calendar,
  Check,
  Menu,
  Minus,
  Play,
  Plus,
  Search,
  ShoppingBag,
  User,
  X,
} from './components/Icons.jsx';
import {
  about as fallbackAbout,
  appPromo,
  blogPosts as fallbackBlogPosts,
  company as fallbackCompany,
  contact as fallbackContact,
  featuredProduct as fallbackFeaturedProduct,
  hero as fallbackHero,
  navItems,
  products as fallbackProducts,
  resources,
} from './content.js';

function getPriceNumber(price) {
  return Number(String(price).replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '')) || 0;
}

function getProductPriceNumber(item) {
  const value = Number(item.priceValue);
  return Number.isFinite(value) && value > 0 ? value : getPriceNumber(item.price);
}

function lineTotal(item) {
  return `${(getProductPriceNumber(item) * item.qty).toLocaleString('nb-NO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} kr`;
}

function blogHref(post) {
  if (post.slug) return `#blog/${post.slug}`;
  return post.href ? new URL(post.href, 'https://vaskmedmeg.no').href : '#blogg';
}

function getProfileName(profile, user) {
  const first = String(profile?.firstName ?? '').trim();
  const last = String(profile?.lastName ?? '').trim();
  const joined = [first, last].filter(Boolean).join(' ').trim();
  if (joined) return joined;
  if (user?.displayName) return user.displayName;
  if (user?.email) return user.email.split('@')[0];
  return 'Kunde';
}

function authErrorMessage(error) {
  const code = String(error?.code ?? '');
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'E-post eller passord stemmer ikke.';
  }
  if (code.includes('email-already-in-use')) {
    return 'Denne e-postadressen er allerede i bruk.';
  }
  if (code.includes('weak-password')) {
    return 'Passordet må være på minst 6 tegn.';
  }
  if (code.includes('invalid-email')) {
    return 'E-postadressen er ikke gyldig.';
  }
  if (code.includes('too-many-requests')) {
    return 'For mange forsøk. Vent litt og prøv igjen.';
  }
  return 'Noe gikk galt. Prøv igjen.';
}

function useEnterAnimation() {
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return entered;
}

export default function App() {
  const [cart, setCart] = useState({});
  const [cartOpen, setCartOpen] = useState(false);
  const [viewAnimation, setViewAnimation] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [featuredQty, setFeaturedQty] = useState(1);
  const [shopProducts, setShopProducts] = useState(fallbackProducts);
  const [shopLoading, setShopLoading] = useState(true);
  const [checkoutStatus, setCheckoutStatus] = useState({ type: 'idle', message: '' });
  const [authView, setAuthView] = useState('login');
  const [authUser, setAuthUser] = useState(null);
  const [authProfile, setAuthProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authStatus, setAuthStatus] = useState({ type: 'idle', message: '' });

  // Custom CMS configurations & routing
  const [config, setConfig] = useState(null);
  const [blogPosts, setBlogPosts] = useState(fallbackBlogPosts);
  const [view, setView] = useState('home');
  const [activeProductId, setActiveProductId] = useState(null);
  const [activeBlogPostSlug, setActiveBlogPostSlug] = useState(null);
  const [cookieConsent, setCookieConsent] = useState(() => localStorage.getItem('cookiesAccepted'));

  // Promotions, Happy Hour & cart quote
  const [promoData, setPromoData] = useState({
    promotions: [],
    activePromotions: [],
    upcomingPromotions: [],
    shippingFee: null,
    freeShippingThreshold: null,
    loyalty: null,
  });
  const [appliedCode, setAppliedCode] = useState('');
  const [usePointsEnabled, setUsePointsEnabled] = useState(false);
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [codeError, setCodeError] = useState('');

  useEffect(() => {
    let alive = true;
    recordShopEvent('site_view', { path: window.location.pathname });

    // Load active Happy Hour / automatic promotions & shipping config (graceful fallback)
    fetchPromotions().then((res) => {
      if (!alive || !res.ok) return;
      setPromoData(res);
    });

    // Load products
    listShopProducts()
      .then((remoteProducts) => {
        if (!alive) return;
        if (remoteProducts.length > 0) {
          setShopProducts(remoteProducts);
        } else {
          setShopProducts(fallbackProducts);
        }
      })
      .catch(() => {
        if (!alive) return;
        setShopProducts(fallbackProducts);
      })
      .finally(() => alive && setShopLoading(false));

    // Load blog posts from Firestore
    getDocs(collection(db, 'blogPosts'))
      .then((snap) => {
        if (!alive) return;
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.published !== false);
        if (list.length > 0) {
          setBlogPosts(list);
        }
      })
      .catch((e) => console.error('Failed to load blog posts:', e));

    // Load dynamic site configurations
    getDoc(doc(db, 'settings', 'siteConfig'))
      .then((snap) => {
        if (!alive) return;
        if (snap.exists()) {
          const data = snap.data();
          setConfig(data);
          // Auto initialize tracking if consent already given
          if (localStorage.getItem('cookiesAccepted') === 'true') {
            initTracking(data.ga4MeasurementId, data.gtmId);
          }
        }
      })
      .catch((e) => console.error('Failed to load site config:', e));

    return () => {
      alive = false;
    };
  }, []);

  // View transition observer
  useEffect(() => {
    setViewAnimation(false);
    const raf = requestAnimationFrame(() => {
      setViewAnimation(true);
    });
    return () => cancelAnimationFrame(raf);
  }, [view]);

  // Hash-based subpages routing observer
  useEffect(() => {
    function handleHashChange() {
      const hash = window.location.hash;
      let targetView = 'home';

      if (hash.startsWith('#product/')) {
        const id = hash.replace('#product/', '');
        setActiveProductId(id);
        targetView = 'product';
        window.scrollTo(0, 0);
      } else if (hash.startsWith('#blog/')) {
        const slug = hash.replace('#blog/', '');
        setActiveBlogPostSlug(slug);
        targetView = 'blog-post';
        window.scrollTo(0, 0);
      } else if (hash === '#blogg') {
        targetView = 'blog';
        window.scrollTo(0, 0);
      } else if (hash === '#terms') {
        targetView = 'terms';
        window.scrollTo(0, 0);
      } else if (hash === '#privacy') {
        targetView = 'privacy';
        window.scrollTo(0, 0);
      } else if (hash === '#cookies') {
        targetView = 'cookies';
        window.scrollTo(0, 0);
      } else if (hash === '#faq') {
        targetView = 'faq';
        window.scrollTo(0, 0);
      } else if (hash.startsWith('#/order-success') || hash.startsWith('#order-success')) {
        targetView = 'order-success';
        window.scrollTo(0, 0);
      } else {
        targetView = 'home';
        if (hash) {
          const el = document.getElementById(hash.substring(1));
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }
      }
      setView(targetView);
      trackPageView(hash || '/', document.title);
    }

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [view]);

  // Cookie consent handles
  function handleAcceptCookies() {
    localStorage.setItem('cookiesAccepted', 'true');
    setCookieConsent('true');
    if (config) {
      initTracking(config.ga4MeasurementId, config.gtmId);
    } else {
      initTracking('G-5KXERDYQPM');
    }
  }

  function handleDeclineCookies() {
    localStorage.setItem('cookiesAccepted', 'false');
    setCookieConsent('false');
  }

  useEffect(() => {
    const unsub = watchSiteAuth(({ user, profile }) => {
      setAuthUser(user);
      setAuthProfile(profile);
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // Scroll reveal observer
  useEffect(() => {
    const timer = setTimeout(() => {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('revealed');
            }
          });
        },
        { threshold: 0.05, rootMargin: '0px 0px -50px 0px' }
      );

      const elements = document.querySelectorAll('.reveal');
      elements.forEach((el) => observer.observe(el));

      return () => {
        elements.forEach((el) => observer.unobserve(el));
      };
    }, 150);

    return () => clearTimeout(timer);
  }, [view, shopLoading]);

  const company = useMemo(() => {
    const defaultVal = fallbackCompany;
    if (!config) return defaultVal;
    return {
      name: config.companyName || defaultVal.name,
      legalName: config.legalName || defaultVal.legalName,
      tagline: config.tagline || defaultVal.tagline,
      announcement: config.announcement || defaultVal.announcement,
      orgNr: config.orgNr || defaultVal.orgNr,
      area: config.area || defaultVal.area,
      heroTitle: config.heroTitle || defaultVal.heroTitle,
      heroLead: config.heroLead && config.heroLead !== DEFAULT_SITE_CONFIG.heroLead ? config.heroLead : defaultVal.heroLead,
    };
  }, [config]);

  const contact = useMemo(() => {
    const defaultVal = fallbackContact;
    if (!config) return defaultVal;
    return {
      email: config.email || defaultVal.email,
      phone: config.phone || defaultVal.phone,
      address: config.address || defaultVal.address,
      instagram: config.instagram || defaultVal.instagram,
      facebook: config.facebook || defaultVal.facebook,
      phoneHref: `tel:${config.phone || defaultVal.phone}`,
    };
  }, [config]);

  const hero = useMemo(() => {
    const defaultVal = fallbackHero;
    if (!config) return defaultVal;
    // Migrate the former stock hero while preserving a custom image set in CMS.
    const hasCustomImage = config.heroImage && config.heroImage !== DEFAULT_SITE_CONFIG.heroImage;
    return {
      image: hasCustomImage ? config.heroImage : defaultVal.image,
      mobileImage: hasCustomImage ? undefined : defaultVal.mobileImage,
      cta: config.heroCta || defaultVal.cta,
    };
  }, [config]);

  const about = useMemo(() => {
    const defaultVal = fallbackAbout;
    if (!config) return defaultVal;
    return {
      title: config.aboutTitle || defaultVal.title,
      image: config.aboutImage || defaultVal.image,
      paragraphs: config.aboutParagraphs ? config.aboutParagraphs.split('\n').filter(Boolean) : defaultVal.paragraphs,
    };
  }, [config]);

  useEffect(() => {
    const hasOverlay = cartOpen || searchOpen || accountOpen || mobileMenuOpen;
    document.body.style.overflow = hasOverlay ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [accountOpen, cartOpen, mobileMenuOpen, searchOpen]);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setCartOpen(false);
        setSearchOpen(false);
        setAccountOpen(false);
        setMobileMenuOpen(false);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const featuredProduct = useMemo(
    () =>
      shopProducts.find((product) => product.featured) ??
      shopProducts[0] ??
      fallbackFeaturedProduct,
    [shopProducts],
  );

  const productMap = useMemo(() => {
    const map = new Map();
    [...shopProducts, featuredProduct].forEach((product) => map.set(product.id, product));
    return map;
  }, [featuredProduct, shopProducts]);

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => {
          const product = productMap.get(id);
          return product ? { ...product, qty } : null;
        })
        .filter(Boolean),
    [cart, productMap],
  );

  const cartCount = cartItems.reduce((sum, item) => sum + item.qty, 0);
  const cartSubtotal = cartItems.reduce((sum, item) => sum + getProductPriceNumber(item) * item.qty, 0);

  const effectiveShippingFee = useMemo(() => {
    if (promoData.shippingFee != null) return promoData.shippingFee;
    if (config?.shippingFee != null) return Number(config.shippingFee);
    return 79;
  }, [promoData.shippingFee, config?.shippingFee]);

  const effectiveFreeShippingThreshold = useMemo(() => {
    if (promoData.freeShippingThreshold != null) return promoData.freeShippingThreshold;
    if (config?.freeShippingThreshold != null) return Number(config.freeShippingThreshold);
    return 599;
  }, [promoData.freeShippingThreshold, config?.freeShippingThreshold]);

  // Fallback client-side quote when backend /quote is unreachable
  const fallbackQuote = useMemo(() => {
    let automaticDiscount = 0;
    const appliedDiscounts = [];
    const promoTotals = new Map();

    for (const item of cartItems) {
      const promoInfo = getProductPromoPrice(item, promoData.activePromotions);
      if (promoInfo) {
        const saving = (promoInfo.originalPrice - promoInfo.discountedPrice) * item.qty;
        if (saving > 0) {
          automaticDiscount += saving;
          const prev = promoTotals.get(promoInfo.promo.id) || {
            title: promoInfo.promo.badge || promoInfo.promo.title || 'Kampanje',
            amount: 0,
            kind: 'automatic',
          };
          prev.amount += saving;
          promoTotals.set(promoInfo.promo.id, prev);
        }
      }
    }
    promoTotals.forEach((entry) => appliedDiscounts.push(entry));
    automaticDiscount = Math.round(automaticDiscount * 100) / 100;
    const afterDiscount = Math.max(0, cartSubtotal - automaticDiscount);

    const hasFreeShipPromo = promoData.activePromotions.some(
      (p) => p.type === 'free_shipping' && afterDiscount >= (p.minSubtotal || 0),
    );
    const qualifiesThreshold =
      effectiveFreeShippingThreshold > 0 && afterDiscount >= effectiveFreeShippingThreshold;
    const shippingFee =
      cartItems.length === 0 || hasFreeShipPromo || qualifiesThreshold ? 0 : effectiveShippingFee;

    return {
      subtotal: cartSubtotal,
      discountTotal: automaticDiscount,
      appliedDiscounts,
      shippingFee,
      freeShippingThreshold: effectiveFreeShippingThreshold,
      total: Math.max(0, afterDiscount + shippingFee),
      appliedCode: '',
      codeValid: false,
    };
  }, [cartItems, cartSubtotal, promoData.activePromotions, effectiveShippingFee, effectiveFreeShippingThreshold]);

  const requestedPoints = useMemo(() => {
    if (!usePointsEnabled || !authUser) return 0;
    return Math.max(0, Math.floor(Number(authProfile?.points ?? 0) || 0));
  }, [usePointsEnabled, authUser, authProfile?.points]);

  useEffect(() => {
    if (!authUser) {
      setUsePointsEnabled(false);
    }
  }, [authUser]);

  // Debounced live quote from shopApi POST /quote
  useEffect(() => {
    if (cartItems.length === 0) {
      setQuote(null);
      setCodeError('');
      setQuoteLoading(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setQuoteLoading(true);
      const res = await fetchCartQuote({
        items: cartItems,
        code: appliedCode,
        usePoints: requestedPoints,
      });
      if (cancelled) return;
      setQuoteLoading(false);

      if (res.ok) {
        setQuote(res);
        setCodeError(res.codeError || '');
      } else if (!res.networkError) {
        setCodeError(res.message || '');
      } else {
        // Network unreachable: silently use fallback quote
        setQuote(null);
        if (appliedCode) {
          setCodeError('Kunne ikke validere rabattkoden akkurat nå. Prøv igjen om litt.');
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cartItems, appliedCode, requestedPoints, authUser?.uid]);

  const activeQuote = quote || fallbackQuote;
  const cartTotal = activeQuote.total;

  function handleApplyCode(rawCode) {
    const clean = String(rawCode || '').trim().toUpperCase();
    setCodeError('');
    setAppliedCode(clean);
  }

  function handleRemoveCode() {
    setAppliedCode('');
    setCodeError('');
  }
  const customerDefaults = useMemo(
    () => ({
      name: getProfileName(authProfile, authUser),
      email: authUser?.email || authProfile?.email || '',
      phone: authProfile?.phoneNumber ? String(authProfile.phoneNumber) : '',
      address: authProfile?.address || '',
      note: '',
    }),
    [authProfile, authUser],
  );

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const score = (text) => String(text ?? '').toLowerCase().includes(query);

    if (!query) {
      return {
        products: shopProducts.slice(0, 4),
        posts: blogPosts.slice(0, 3),
        resources: resources.slice(0, 3),
      };
    }

    return {
      products: shopProducts.filter(
        (product) =>
          score(product.title) ||
          score(product.subtitle) ||
          score(product.description) ||
          product.details?.some(score),
      ),
      posts: blogPosts.filter((post) => score(post.title) || score(post.excerpt)),
      resources: resources.filter((resource) => score(resource.title) || score(resource.text) || score(resource.type)),
    };
  }, [searchQuery, shopProducts, blogPosts]);

  const mailHref = useMemo(() => {
    const subject = 'Handlekurv fra vaskmedmeg.no';
    const body = cartItems.length
      ? [
          'Hei Raluca,',
          '',
          'Jeg vil gjerne bestille / høre mer om:',
          ...cartItems.map((item) => `- ${item.title} x ${item.qty} (${lineTotal(item)})`),
          '',
          `Estimert totalsum: ${cartTotal.toLocaleString('nb-NO', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} kr`,
          '',
          'Navn:',
          'Telefon:',
          'Adresse:',
        ].join('\n')
      : 'Hei Raluca, jeg har et spørsmål om vaskmedmeg.';

    return `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }, [cartItems, cartTotal]);

  function addToCart(product, qty = 1) {
    setCart((current) => ({
      ...current,
      [product.id]: (current[product.id] ?? 0) + qty,
    }));
    setSearchOpen(false);
    setAccountOpen(false);
    setMobileMenuOpen(false);
    setCartOpen(true);
    setCheckoutStatus({ type: 'idle', message: '' });
    recordShopEvent('add_to_cart', { productId: product.id, title: product.title, qty });
  }

  function updateCart(productId, nextQty) {
    setCart((current) => {
      const qty = Math.max(0, nextQty);
      if (qty === 0) {
        const { [productId]: _removed, ...rest } = current;
        return rest;
      }
      return { ...current, [productId]: qty };
    });
  }

  async function submitCheckout(customer) {
    if (cartItems.length === 0) return;
    setCheckoutStatus({ type: 'loading', message: 'Behandler betaling...' });

    const finalTotal = activeQuote.total;
    trackCheckoutStarted(cartItems, finalTotal);
    recordShopEvent('checkout_started', {
      total: finalTotal,
      paymentMethod: customer.paymentMethod || 'stripe',
      code: appliedCode || '',
    });

    const successUrl = `${window.location.origin}${window.location.pathname}#/order-success`;
    const cancelUrl = window.location.href;

    const apiRes = await submitShopCheckout({
      items: cartItems,
      code: appliedCode,
      usePoints: requestedPoints,
      customer,
      paymentMethod: customer.paymentMethod,
      successUrl,
      cancelUrl,
    });

    if (apiRes.ok) {
      const orderTotal = apiRes.total != null ? apiRes.total : finalTotal;
      if (apiRes.url) {
        sessionStorage.setItem(
          'pendingPurchase',
          JSON.stringify({
            orderId: apiRes.orderId,
            total: orderTotal,
            items: cartItems.map((item) => ({
              ...item,
              priceValue: getProductPriceNumber(item),
            })),
            method: customer.paymentMethod,
          }),
        );
        setCart({});
        setAppliedCode('');
        setUsePointsEnabled(false);
        window.location.href = apiRes.url;
        return;
      }

      // Non-redirect payment (e.g. bank_transfer)
      const ref = apiRes.paymentReference || `KID-${Math.floor(100000000 + Math.random() * 900000000)}`;
      const bankAccount = apiRes.bankAccount || config?.bankAccount || '1234.56.78901';
      setCart({});
      setAppliedCode('');
      setUsePointsEnabled(false);
      setCheckoutStatus({
        type: 'success',
        message: `Bestilling sendt! Overfør ${orderTotal.toLocaleString('nb-NO')} kr til konto: ${bankAccount} med KID: ${ref}.`,
      });
      trackPurchase(apiRes.orderId, orderTotal, cartItems, customer.paymentMethod || 'bank_transfer');
      recordShopEvent('order_created', {
        orderId: apiRes.orderId,
        total: orderTotal,
        paymentMethod: customer.paymentMethod || 'bank_transfer',
      });
      return;
    }

    // Fallback to direct Firestore order ONLY for bank_transfer if shopApi is unreachable
    if (apiRes.networkError && customer.paymentMethod === 'bank_transfer') {
      const ref = 'KID-' + Math.floor(100000000 + Math.random() * 900000000);
      try {
        const orderId = await createShopOrder({
          customer: {
            ...customer,
            paymentStatus: 'pending_bank_transfer',
            paymentReference: ref,
          },
          items: cartItems.map((item) => ({
            ...item,
            priceValue: getProductPriceNumber(item),
          })),
          total: finalTotal,
        });

        setCart({});
        setAppliedCode('');
        setCheckoutStatus({
          type: 'success',
          message: `Bestilling sendt! Overfør ${finalTotal.toLocaleString('nb-NO')} kr til konto: ${config?.bankAccount || '1234.56.78901'} med KID: ${ref}.`,
        });

        trackPurchase(orderId, finalTotal, cartItems, 'bank_transfer');
        recordShopEvent('order_created', { orderId, total: finalTotal, paymentMethod: 'bank_transfer' });
      } catch (error) {
        console.error('Checkout fallback failed:', error);
        setCheckoutStatus({
          type: 'error',
          message: 'Kunne ikke fullføre bestillingen akkurat nå. Vennligst prøv igjen.',
        });
      }
      return;
    }

    setCheckoutStatus({
      type: 'error',
      message: apiRes.error || 'Betaling feilet. Vennligst prøv igjen.',
    });
  }

  async function handleLogin(credentials) {
    setAuthBusy(true);
    setAuthStatus({ type: 'idle', message: '' });
    try {
      await signInSiteUser(credentials);
      setAuthStatus({ type: 'success', message: 'Du er logget inn.' });
      recordShopEvent('site_login', { email: credentials.email.trim() });
    } catch (error) {
      setAuthStatus({ type: 'error', message: authErrorMessage(error) });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegister(payload) {
    setAuthBusy(true);
    setAuthStatus({ type: 'idle', message: '' });
    try {
      await registerSiteUser(payload);
      setAuthStatus({ type: 'success', message: 'Kontoen er opprettet og du er logget inn.' });
      recordShopEvent('site_register', { email: payload.email.trim() });
    } catch (error) {
      setAuthStatus({ type: 'error', message: authErrorMessage(error) });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    await signOutSiteUser();
    setAuthStatus({ type: 'idle', message: '' });
  }

  function openCart() {
    setSearchOpen(false);
    setAccountOpen(false);
    setMobileMenuOpen(false);
    setCartOpen(true);
  }

  function openSearch() {
    setCartOpen(false);
    setAccountOpen(false);
    setMobileMenuOpen(false);
    setSearchOpen(true);
  }

  function openAccount(view = 'login') {
    setAuthView(view);
    setCartOpen(false);
    setSearchOpen(false);
    setMobileMenuOpen(false);
    setAccountOpen(true);
  }

  function openMobileMenu() {
    setCartOpen(false);
    setSearchOpen(false);
    setAccountOpen(false);
    setMobileMenuOpen(true);
  }

  return (
    <>
      <a className="skip-link" href="#main-content">Hopp til innhold</a>
      <PromoBanner
        activePromotions={promoData.activePromotions}
        upcomingPromotions={promoData.upcomingPromotions}
      />
      <Header
        cartCount={cartCount}
        signedIn={Boolean(authUser)}
        onCartOpen={openCart}
        onSearchOpen={openSearch}
        onAccountOpen={() => openAccount(authUser ? 'profile' : 'login')}
        onMobileMenuOpen={openMobileMenu}
        menuOpen={mobileMenuOpen}
        company={company}
      />
      {searchOpen && (
        <SearchOverlay
          open={searchOpen}
          query={searchQuery}
          setQuery={setSearchQuery}
          results={searchResults}
          onClose={() => setSearchOpen(false)}
          onOpenProduct={(productId) => {
            setSearchOpen(false);
            window.location.hash = `#product/${productId}`;
          }}
        />
      )}
      {accountOpen && (
        <AccountDrawer
          open={accountOpen}
          view={authView}
          setView={setAuthView}
          user={authUser}
          profile={authProfile}
          loading={authLoading}
          busy={authBusy}
          status={authStatus}
          onClose={() => setAccountOpen(false)}
          onLogin={handleLogin}
          onRegister={handleRegister}
          onLogout={handleLogout}
          onOpenCart={openCart}
        />
      )}
      {mobileMenuOpen && (
        <MobileMenuDrawer
          open={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          onSearchOpen={openSearch}
          onAccountOpen={() => openAccount(authUser ? 'profile' : 'login')}
          onCartOpen={openCart}
        />
      )}
      {cartOpen && (
        <CartDrawer
          open={cartOpen}
          items={cartItems}
          total={cartTotal}
          quote={activeQuote}
          quoteLoading={quoteLoading}
          appliedCode={appliedCode}
          codeError={codeError}
          onApplyCode={handleApplyCode}
          onRemoveCode={handleRemoveCode}
          freeShippingThreshold={effectiveFreeShippingThreshold}
          mailHref={mailHref}
          signedIn={Boolean(authUser)}
          siteProfile={authProfile}
          loyalty={promoData.loyalty}
          usePointsEnabled={usePointsEnabled}
          onToggleUsePoints={setUsePointsEnabled}
          customerDefaults={customerDefaults}
          checkoutStatus={checkoutStatus}
          onClose={() => setCartOpen(false)}
          onQty={updateCart}
          onCheckout={submitCheckout}
          onOpenAccount={() => openAccount('login')}
          config={config}
        />
      )}

      <main id="main-content" className={viewAnimation ? 'view-fade-in' : 'view-fade-out'}>
        {view === 'home' && (
          <>
            <HeroSection company={company} hero={hero} />
            <RoutinesSection />
            <FeaturedProductSection
              product={featuredProduct}
              qty={featuredQty}
              setQty={setFeaturedQty}
              onAdd={() => addToCart(featuredProduct, featuredQty)}
              activePromotions={promoData.activePromotions}
            />
            <ProductGrid
              products={shopProducts}
              loading={shopLoading}
              onAdd={addToCart}
              activePromotions={promoData.activePromotions}
            />
            <ResourceSection />
            <TestimonialBand />
            <AppPromoSection />
            <BlogSection posts={blogPosts} />
            <AboutSection about={about} />
            <ContactSection company={company} contact={contact} />
          </>
        )}
        {view === 'product' && (
          <ProductDetailPage
            productId={activeProductId}
            products={shopProducts}
            onAdd={addToCart}
            onBack={() => { window.location.hash = '#produkter'; }}
            activePromotions={promoData.activePromotions}
          />
        )}
        {view === 'blog' && (
          <BlogListPage
            posts={blogPosts}
            onBack={() => { window.location.hash = ''; }}
          />
        )}
        {view === 'blog-post' && (
          <BlogPostPage
            slug={activeBlogPostSlug}
            posts={blogPosts}
            onBack={() => { window.location.hash = '#blogg'; }}
          />
        )}
        {view === 'terms' && (
          <LegalPage
            title="Vilkår og betingelser"
            type="terms"
            onBack={() => { window.location.hash = ''; }}
          />
        )}
        {view === 'privacy' && (
          <LegalPage
            title="Personvernerklæring"
            type="privacy"
            onBack={() => { window.location.hash = ''; }}
          />
        )}
        {view === 'cookies' && (
          <LegalPage
            title="Erklæring om informasjonskapsler"
            type="cookies"
            onBack={() => { window.location.hash = ''; }}
          />
        )}
        {view === 'faq' && (
          <FAQView
            onBack={() => { window.location.hash = ''; }}
          />
        )}
        {view === 'order-success' && (
          <OrderSuccessView
            onBack={() => { window.location.hash = ''; }}
          />
        )}
      </main>

      <SiteFooter company={company} contact={contact} />

      {cookieConsent !== 'true' && cookieConsent !== 'false' && (
        <div className="cookie-banner">
          <h3>Personvern og informasjonskapsler</h3>
          <p>Vi bruker informasjonskapsler (cookies) for å gi deg den beste opplevelsen på nettsiden vår, måle trafikk og analysere bruk. Vennligst velg om du aksepterer dette.</p>
          <div className="cookie-actions">
            <button className="btn btn-mint btn-sm" onClick={handleAcceptCookies}>Aksepter alle</button>
            <button className="btn btn-outline btn-sm" onClick={handleDeclineCookies}>Avslå</button>
          </div>
        </div>
      )}

    </>
  );
}

function PromoBanner({ activePromotions, upcomingPromotions }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activePromo = useMemo(
    () => (activePromotions || []).find((p) => p.activeNow) || null,
    [activePromotions],
  );

  const upcomingPromo = useMemo(() => {
    if (activePromo) return null;
    const within24h = (upcomingPromotions || [])
      .map((p) => ({ promo: p, startMs: p.nextStartsAt ? Date.parse(p.nextStartsAt) : NaN }))
      .filter((x) => Number.isFinite(x.startMs) && x.startMs > nowMs && x.startMs - nowMs <= 24 * 3600 * 1000)
      .sort((a, b) => a.startMs - b.startMs);
    return within24h[0] || null;
  }, [activePromo, upcomingPromotions, nowMs]);

  useEffect(() => {
    if (!activePromo && !upcomingPromo) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activePromo, upcomingPromo]);

  if (activePromo) {
    const endsMs = activePromo.currentEndsAt ? Date.parse(activePromo.currentEndsAt) : NaN;
    const remainingMs = Number.isFinite(endsMs) ? endsMs - nowMs : 0;

    return (
      <div className="promo-banner is-live" role="region" aria-label="Aktiv kampanje">
        <div className="container promo-banner-inner">
          <span className="promo-banner-pill">⚡ {activePromo.badge || 'HAPPY HOUR'}</span>
          <span className="promo-banner-text">
            {activePromo.title || 'Automatisk rabatt trekkes fra i kassen!'}
          </span>
          {remainingMs > 0 && (
            <span className="promo-banner-timer" aria-live="off">
              Slutter om <strong>{formatCountdownHMS(remainingMs)}</strong>
            </span>
          )}
        </div>
      </div>
    );
  }

  if (upcomingPromo) {
    const remainingMs = Math.max(0, upcomingPromo.startMs - nowMs);
    return (
      <div className="promo-banner is-upcoming" role="region" aria-label="Kommende kampanje">
        <div className="container promo-banner-inner">
          <span className="promo-banner-text">
            🕒 Neste {upcomingPromo.promo.title || 'Happy Hour'} starter om{' '}
            <strong className="promo-banner-countdown-inline">{formatCountdownHMS(remainingMs)}</strong>
          </span>
        </div>
      </div>
    );
  }

  return null;
}

function Header({ cartCount, signedIn, onCartOpen, onSearchOpen, onAccountOpen, onMobileMenuOpen, menuOpen, company }) {
  return (
    <header className="site-header">
      <div className="header-main container">
        <a className="logo-lockup" href="#start" aria-label={`${company.name} hjem`}>
          <img src="/logo.png" alt="" width="40" height="40" />
          <span>{company.name}</span>
        </a>

        <nav className="header-actions" aria-label="Butikk og meny">
          <button className="icon-btn search-btn" type="button" aria-label="Søk" title="Søk" onClick={onSearchOpen}>
            <Search width={21} height={21} />
          </button>
          <button className="icon-btn account-btn" type="button" aria-label={signedIn ? 'Min konto' : 'Logg inn'} title={signedIn ? 'Min konto' : 'Logg inn'} onClick={onAccountOpen}>
            <User width={23} height={23} />
          </button>
          <button className="icon-btn bag-btn" type="button" aria-label={cartCount ? `Handlekurv (${cartCount})` : 'Handlekurv'} title="Handlekurv" onClick={onCartOpen}>
            <ShoppingBag width={23} height={23} />
            {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
          </button>
          <button className="menu-toggle" type="button" aria-label="Meny" aria-expanded={menuOpen} aria-controls="site-menu" onClick={onMobileMenuOpen}>
            <span>Meny</span>
            <Menu width={23} height={23} />
          </button>
        </nav>
      </div>
    </header>
  );
}

function SearchOverlay({ open, query, setQuery, results, onClose, onOpenProduct }) {
  const hasResults = results.products.length || results.posts.length || results.resources.length;
  const entered = useEnterAnimation();

  return (
    <div className={`site-overlay ${open ? 'open' : ''} ${entered ? 'entered' : ''}`} aria-hidden={!open} onClick={onClose}>
      <div className="search-sheet container" onClick={(event) => event.stopPropagation()}>
        <div className="search-shell">
          <Search width={22} height={22} />
          <input
            autoFocus
            type="search"
            value={query}
            placeholder="Sok etter produkter, blogg eller ressurser"
            onChange={(event) => setQuery(event.target.value)}
          />
          <button className="icon-btn" type="button" aria-label="Lukk sok" onClick={onClose}>
            <X width={22} height={22} />
          </button>
        </div>

        <div className="search-results">
          <SearchGroup title="Produkter" items={results.products} empty="Ingen produkter passer soket." renderItem={(product) => (
            <button key={product.id} type="button" className="search-result" onClick={() => onOpenProduct(product.id)}>
              <img src={product.image} alt="" />
              <div>
                <strong>{product.title}</strong>
                <p>{product.subtitle || product.description || product.price}</p>
              </div>
              <span>{product.price}</span>
            </button>
          )} />

          <SearchGroup title="Gratis ressurser" items={results.resources} empty="Ingen ressurser passer soket." renderItem={(resource) => (
            <a key={resource.title} className="search-result" href="#ressurser" onClick={onClose}>
              <img src={resource.image} alt="" />
              <div>
                <strong>{resource.title}</strong>
                <p>{resource.text}</p>
              </div>
              <span>{resource.type}</span>
            </a>
          )} />

          <SearchGroup title="Vaskebloggen" items={results.posts} empty="Ingen blogginnlegg passer soket." renderItem={(post) => (
            <a key={post.id || post.title} className="search-result" href={blogHref(post)} onClick={onClose}>
              <img src={post.image} alt="" />
              <div>
                <strong>{post.title}</strong>
                <p>{post.excerpt}</p>
              </div>
              <span>{post.date}</span>
            </a>
          )} />

          {!hasResults && query.trim() && (
            <div className="search-empty">
              <p>Ingen treff. Prov med produktnavn, kategori eller bloggtema.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SearchGroup({ title, items, empty, renderItem }) {
  return (
    <section className="search-group">
      <div className="section-title left">
        <h2>{title}</h2>
      </div>
      {items.length === 0 ? <p className="search-group-empty">{empty}</p> : <div className="search-group-list">{items.map(renderItem)}</div>}
    </section>
  );
}

function AccountDrawer({
  open,
  view,
  setView,
  user,
  profile,
  loading,
  busy,
  status,
  onClose,
  onLogin,
  onRegister,
  onLogout,
  onOpenCart,
}) {
  const entered = useEnterAnimation();

  return (
    <div className={`site-overlay ${open ? 'open' : ''} ${entered ? 'entered' : ''}`} aria-hidden={!open} onClick={onClose}>
      <aside className={`account-modal ${user ? 'profile' : view}`} onClick={(event) => event.stopPropagation()}>
        <div className="cart-head">
          <h2>{user ? 'Min konto' : 'Logg inn eller opprett konto'}</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Lukk konto">
            <X width={19} height={19} />
          </button>
        </div>

        {loading ? (
          <p className="auth-muted">Laster konto...</p>
        ) : user ? (
          <div className="account-summary">
            <div className="account-avatar">{getProfileName(profile, user).slice(0, 1).toUpperCase()}</div>
            <div>
              <h3>{getProfileName(profile, user)}</h3>
              <p>{user.email}</p>
              <span className="account-role">{String(profile?.role || 'customer').toUpperCase()}</span>
            </div>
            <div className="account-actions">
              <button className="btn btn-mint btn-wide" type="button" onClick={onOpenCart}>
                Gå til handlekurv
              </button>
              <button className="btn btn-outline btn-wide" type="button" onClick={onLogout}>
                Logg ut
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="auth-tabs" role="tablist" aria-label="Konto faner">
              <button
                type="button"
                className={`auth-tab ${view === 'login' ? 'active' : ''}`}
                onClick={() => setView('login')}
              >
                Logg inn
              </button>
              <button
                type="button"
                className={`auth-tab ${view === 'register' ? 'active' : ''}`}
                onClick={() => setView('register')}
              >
                Opprett konto
              </button>
            </div>

            {status.message && <p className={`checkout-status ${status.type}`}>{status.message}</p>}

            <div className={`auth-stage ${view}`}>
              {view === 'login' ? <LoginForm busy={busy} onSubmit={onLogin} /> : <RegisterForm busy={busy} onSubmit={onRegister} />}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

function LoginForm({ busy, onSubmit }) {
  const [form, setForm] = useState({ email: '', password: '' });

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  function submit(event) {
    event.preventDefault();
    onSubmit(form);
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <p className="auth-muted">Logg inn for raskere bestilling og et ryddigere kundeomrade.</p>
      <input required type="email" placeholder="E-post" value={form.email} onChange={update('email')} />
      <input required type="password" placeholder="Passord" value={form.password} onChange={update('password')} />
      <button className="btn btn-mint btn-wide" type="submit" disabled={busy}>
        {busy ? 'Logger inn...' : 'Logg inn'}
      </button>
    </form>
  );
}

function RegisterForm({ busy, onSubmit }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [localError, setLocalError] = useState('');

  function update(field) {
    return (event) => {
      setLocalError('');
      setForm((current) => ({ ...current, [field]: event.target.value }));
    };
  }

  function submit(event) {
    event.preventDefault();
    if (form.password !== form.confirmPassword) {
      setLocalError('Passordene matcher ikke.');
      return;
    }
    onSubmit({ name: form.name, email: form.email, password: form.password });
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <p className="auth-muted">Opprett en enkel kundekonto for bestillinger og senere medlemsfordeler.</p>
      <input required placeholder="Fullt navn" value={form.name} onChange={update('name')} />
      <input required type="email" placeholder="E-post" value={form.email} onChange={update('email')} />
      <input required type="password" placeholder="Passord" value={form.password} onChange={update('password')} />
      <input required type="password" placeholder="Gjenta passord" value={form.confirmPassword} onChange={update('confirmPassword')} />
      {localError && <p className="checkout-status error">{localError}</p>}
      <button className="btn btn-mint btn-wide" type="submit" disabled={busy}>
        {busy ? 'Oppretter konto...' : 'Opprett konto'}
      </button>
    </form>
  );
}

function MobileMenuDrawer({ open, onClose, onSearchOpen, onAccountOpen, onCartOpen }) {
  const entered = useEnterAnimation();
  const panelRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    panelRef.current?.querySelector('button')?.focus();
    return () => previousFocus?.focus();
  }, []);

  function containFocus(event) {
    if (event.key !== 'Tab') return;
    const controls = panelRef.current.querySelectorAll('a[href], button:not([disabled])');
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className={`site-overlay ${open ? 'open' : ''} ${entered ? 'entered' : ''}`} aria-hidden={!open} onClick={onClose}>
      <aside ref={panelRef} id="site-menu" className="mobile-nav-panel" role="dialog" aria-modal="true" aria-labelledby="site-menu-title" onKeyDown={containFocus} onClick={(event) => event.stopPropagation()}>
        <div className="cart-head">
          <h2 id="site-menu-title">Utforsk Vaskmedmeg</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Lukk meny">
            <X width={19} height={19} />
          </button>
        </div>
        <nav className="mobile-nav-links" aria-label="Hovedmeny">
          {navItems.map((item) => (
            <a key={item.href} href={item.href} onClick={onClose}>
              {item.label}
            </a>
          ))}
          <a href="#rutiner" onClick={onClose}>Vaskerutiner</a>
          <a href="#app" onClick={onClose}>Vaskmedmeg App</a>
        </nav>
        <div className="mobile-nav-actions">
          <button className="btn btn-outline btn-wide" type="button" onClick={onSearchOpen}>Sok</button>
          <button className="btn btn-outline btn-wide" type="button" onClick={onAccountOpen}>Konto</button>
          <button className="btn btn-mint btn-wide" type="button" onClick={onCartOpen}>Handlekurv</button>
        </div>
      </aside>
    </div>
  );
}

function HeroSection({ company, hero }) {
  return (
    <section className="home-hero" id="start" aria-labelledby="hero-title">
      <picture className="home-hero-media" aria-hidden="true">
        {hero.mobileImage && <source media="(max-width: 900px)" srcSet={hero.mobileImage} />}
        <img src={hero.image} alt="" width="1672" height="941" fetchpriority="high" />
      </picture>
      <div className="container home-hero-inner">
        <div className="home-hero-copy">
          <span className="home-hero-eyebrow">Litt og ofte. Mer tid til livet.</span>
          <h1 id="hero-title">{company.name}</h1>
          <h2>{company.heroTitle}</h2>
          <p>{company.heroLead}</p>
          <a className="hero-cta" href="#rutiner" onClick={() => trackCtaClick('hero_explore', '#rutiner')}>
            {hero.cta}
          </a>
          <div className="hero-signature">
            <span>Raluca Moldovan</span>
            <p>Faglært renholder · 15 års erfaring</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function RoutinesSection() {
  const daily = [
    { title: 'Ri opp senger', desc: 'Gjør soverommet trivelig med en gang.' },
    { title: 'Tørk av benker', desc: 'Kjøkkenbenker og vask holdes rene etter måltider.' },
    { title: 'Sjekk gulv', desc: 'Rask feiing eller støvsuging av smuler under bordet.' },
    { title: 'Oppvasken', desc: 'Tøm oppvaskmaskinen og hold benken tom.' },
    { title: 'Ryddesjau', desc: '5 minutter på kvelden for å legge ting på plass.' }
  ];

  const weekly = [
    { title: 'Mandag: Støvtørk', desc: 'Tørk overflater, hyller og lister raskt.' },
    { title: 'Tirsdag: Støvsuging', desc: 'Fokusområder og store gulvflater.' },
    { title: 'Onsdag: Gulvvask', desc: 'Frisk vask av fliser, parkett og ganggulv.' },
    { title: 'Torsdag: Badet', desc: 'Hovedrengjøring av toalett, dusj og vask.' },
    { title: 'Fredag: Førstehjelp', desc: 'Eventuelle oppgaver du ikke rakk i uken.' }
  ];

  return (
    <section className="routines-section" id="rutiner">
      <div className="container">
        <div className="section-title">
          <span>Vaskesystemet</span>
          <h2>Ralucas Vaskerutiner</h2>
          <p>Følg denne enkle rutinen litt hver dag for å holde hjemmet rent uten stress.</p>
        </div>

        <div className="routines-grid">
          <div className="routine-column">
            <h3>
              <Check width={22} height={22} style={{ color: 'var(--success)' }} />
              Daglige gjøremål
            </h3>
            <div className="routine-list">
              {daily.map((step, i) => (
                <div key={i} className="routine-step">
                  <div className="routine-step-num">{i + 1}</div>
                  <div className="routine-step-text">
                    <strong>{step.title}</strong>
                    <p>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="routine-column">
            <h3>
              <Calendar width={22} height={22} style={{ color: 'var(--navy)' }} />
              Ukentlig vaskeplan
            </h3>
            <div className="routine-list">
              {weekly.map((step, i) => (
                <div key={i} className="routine-step">
                  <div className="routine-step-num">{i + 1}</div>
                  <div className="routine-step-text">
                    <strong>{step.title}</strong>
                    <p>{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TestimonialBand() {
  return (
    <section className="testimonial-editorial reveal">
      <div className="container testimonial-quote-box">
        <span className="eyebrow">Litt og ofte</span>
        <blockquote>
          Det er lettere å holde det rent enn å gjøre rent.
        </blockquote>
        <cite>Ralucas vaskefilosofi</cite>
      </div>
    </section>
  );
}

function FeaturedProductSection({ product, qty, setQty, onAdd, activePromotions = [] }) {
  const promo = getProductPromoPrice(product, activePromotions);
  const displayPrice = promo ? promo.formattedDiscounted : product.price;
  const displayCompare = promo ? promo.formattedOriginal : product.compareAt;
  const displayBadge = promo ? `⚡ ${promo.badge}` : product.badge;

  return (
    <section className="featured-band reveal" id="butikk">
      <div className="featured-product container">
      <a className="product-image-panel" href={`#product/${product.id}`} aria-label={`Se ${product.title}`}>
        <img src={product.image} alt={product.title} loading="lazy" width="600" height="600" />
      </a>

      <div className="product-info-panel">
        <span className="eyebrow">Utvalgt av Raluca</span>
        <h2><a href={`#product/${product.id}`}>{product.title}</a></h2>
        <p className="subtitle">{product.subtitle}</p>
        <div className="price-row">
          <span className="sale-price">{displayPrice}</span>
          {displayCompare && <span className="compare-price">{displayCompare}</span>}
          {displayBadge && <span className={`sale-badge ${promo ? 'is-promo' : ''}`}>{displayBadge}</span>}
        </div>
        <p className="tax-note">Inkludert mva. Frakt beregnes ved kassen.</p>
        {product.description && <p className="product-description">{product.description}</p>}
        {product.details?.length > 0 && (
          <ul className="detail-list">
            {product.details.map((detail) => <li key={detail}><Check width={16} height={16} />{detail}</li>)}
          </ul>
        )}
        <div className="purchase-row">
          <QuantityControl id="featured-qty" qty={qty} onChange={setQty} />
          <button className="btn btn-solid" type="button" onClick={onAdd} disabled={product.inventory === 0}>
            <ShoppingBag width={18} height={18} />
            {product.inventory === 0 ? 'Utsolgt' : 'Legg i handlekurv'}
          </button>
        </div>
        <a className="underlined-link" href={`#product/${product.id}`}>Se produktdetaljer</a>
      </div>
      </div>
    </section>
  );
}

function QuantityControl({ id, qty, onChange }) {
  return (
    <div className="quantity-field">
      <label className="qty-label" htmlFor={id}>Antall</label>
      <div className="qty-control">
        <button type="button" disabled={qty <= 1} onClick={() => onChange(Math.max(1, qty - 1))} aria-label="Senk antall"><Minus width={16} height={16} /></button>
        <input id={id} type="number" min="1" max="99" value={qty} onChange={(event) => {
          const value = event.target.valueAsNumber;
          if (Number.isFinite(value)) onChange(Math.min(99, Math.max(1, Math.trunc(value))));
        }} />
        <button type="button" disabled={qty >= 99} onClick={() => onChange(Math.min(99, qty + 1))} aria-label="Øk antall"><Plus width={16} height={16} /></button>
      </div>
    </div>
  );
}

function ProductGrid({ products, loading, onAdd, activePromotions = [] }) {
  const [category, setCategory] = useState('Alle');
  const [query, setQuery] = useState('');
  const categories = [...new Set(products.map((product) => product.category).filter(Boolean))];
  const filtered = products.filter((product) =>
    (category === 'Alle' || product.category === category) &&
    `${product.title} ${product.subtitle || ''} ${product.category || ''}`.toLocaleLowerCase('nb-NO').includes(query.trim().toLocaleLowerCase('nb-NO')),
  );

  return (
    <section className="product-section container reveal" id="produkter" aria-busy={loading}>
      <div className="shop-heading">
        <div className="section-title left">
          <span>Butikken</span>
          <h2>Mine favoritter til hjemmet.</h2>
          <p>Gode produkter som gjør den daglige vasken litt enklere.</p>
        </div>
        <a className="underlined-link" href="#kontakt">Spør Raluca</a>
      </div>
      <div className="shop-toolbar">
        <div className="shop-search">
          <Search width={18} height={18} />
          <input type="search" aria-label="Søk i butikken" placeholder="Søk etter produkter" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <select aria-label="Produktkategori" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="Alle">Alle kategorier</option>
          {categories.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <span className="product-count" role="status">{filtered.length} produkter</span>
      </div>

      <div className="product-grid">
        {filtered.map((product) => {
          const promo = getProductPromoPrice(product, activePromotions);
          const displayPrice = promo ? promo.formattedDiscounted : product.price;
          const displayCompare = promo ? promo.formattedOriginal : product.compareAt;
          const displayBadge = promo ? `⚡ ${promo.badge}` : product.badge;

          return (
            <article className="product-card" key={product.id}>
              <a className="product-card-media" href={`#product/${product.id}`} aria-label={`Se ${product.title}`}>
                {displayBadge && (
                  <span className={`card-badge ${promo ? 'card-badge-promo' : ''}`}>{displayBadge}</span>
                )}
                <img src={product.image} alt={product.title} loading="lazy" width="400" height="400" />
              </a>
              <div className="product-card-body">
                <h3><a href={`#product/${product.id}`}>{product.title}</a></h3>
                <p>{product.subtitle}</p>
                <div className="product-card-bottom">
                <div className="card-price">
                  {displayCompare && <span>{displayCompare}</span>}
                  <strong className={promo ? 'card-price-promo' : ''}>{displayPrice}</strong>
                </div>
                {product.options?.length > 0 && product.inventory !== 0 ? (
                  <a className="product-add" href={`#product/${product.id}`} aria-label={`Velg alternativer for ${product.title}`}>Velg</a>
                ) : (
                  <button className="product-add" type="button" disabled={product.inventory === 0} aria-label={`${product.inventory === 0 ? 'Utsolgt' : 'Legg i handlekurv'}: ${product.title}`} title={product.inventory === 0 ? 'Utsolgt' : 'Legg i handlekurv'} onClick={() => onAdd(product)}>
                    {product.inventory === 0 ? <Minus width={18} height={18} /> : <Plus width={18} height={18} />}
                  </button>
                )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {!filtered.length && <div className="shop-empty"><h3>Ingen produkter funnet.</h3><button className="underlined-link" type="button" onClick={() => { setCategory('Alle'); setQuery(''); }}>Vis alle produkter</button></div>}
    </section>
  );
}

function ResourceSection() {
  return (
    <section className="mint-band reveal" id="ressurser">
      <div className="container">
        <div className="section-title left">
          <span>Gratis ressurser</span>
          <h2>Månedelige sjekklister</h2>
          <p>Enkle planer og sjekklister for litt mer oversikt i hverdagen.</p>
        </div>

        <div className="resource-grid">
          {resources.map((resource) => (
            <article className="resource-card" key={resource.title}>
              <img src={resource.image} alt={resource.title} loading="lazy" />
              <div>
                <span>{resource.type}</span>
                <h3>{resource.title}</h3>
                <p>{resource.text}</p>
                <a href="#kontakt">Be om planen</a>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function AppPromoSection() {
  const [activeScreen, setActiveScreen] = useState(0);
  const screen = appPromo.screens[activeScreen];
  return (
    <section className="app-band reveal" id="app">
      <div className="app-promo container">
      <div className="app-copy">
        <span className="eyebrow">Vaskmedmeg App</span>
        <h2>{appPromo.title}</h2>
        <p>{appPromo.lead}</p>
        <ul>
          {appPromo.points.map((point) => (
            <li key={point}>
              <Check width={15} height={15} />
              {point}
            </li>
          ))}
        </ul>
        <div className="store-buttons">
          <a className="store-btn" href={appPromo.appStoreUrl} target="_blank" rel="noopener noreferrer" aria-label="Last ned Vaskmedmeg på App Store">
            <Apple width={26} height={26} /><span><small>Last ned på</small><strong>App Store</strong></span>
          </a>
          <a className="store-btn" href={appPromo.googlePlayUrl} target="_blank" rel="noopener noreferrer" aria-label="Last ned Vaskmedmeg på Google Play">
            <Play width={24} height={24} /><span><small>Tilgjengelig på</small><strong>Google Play</strong></span>
          </a>
        </div>
      </div>

      <div className="app-visuals">
        <div className="screen-switcher" role="group" aria-label="Appvisning">
          {appPromo.screens.map((item, index) => <button key={item.title} type="button" aria-pressed={activeScreen === index} onClick={() => setActiveScreen(index)}>{item.title}</button>)}
        </div>
        <figure className="app-device">
          <img key={screen.image} src={screen.image} alt={`${screen.title} i Vaskmedmeg app`} loading="lazy" width="828" height="1792" />
        </figure>
      </div>
      </div>
    </section>
  );
}

function BlogSection({ posts }) {
  const displayPosts = (posts || []).slice(0, 3);
  return (
    <section className="blog-band reveal" id="blogg">
      <div className="container">
        <div className="section-title left">
          <h2>Vaskebloggen</h2>
          <p>Råd, rutiner og realistiske vaskefilosofier fra Raluca.</p>
        </div>

        <div className="blog-grid">
          {displayPosts.map((post) => (
            <article className="blog-card" key={post.id || post.title}>
              <img src={post.image} alt={post.title} loading="lazy" />
              <div>
                <h3>
                  <a href={blogHref(post)}>{post.title}</a>
                </h3>
                <time>{post.createdAtMillis ? new Date(post.createdAtMillis).toLocaleDateString('nb-NO') : post.date}</time>
                <p>{post.excerpt}</p>
              </div>
            </article>
          ))}
        </div>

        <div style={{ textAlign: 'center', marginTop: 32 }}>
          <a className="btn btn-mint" href="#blogg" onClick={() => { window.location.hash = '#blogg'; }}>
            Vis alle artikler
          </a>
        </div>
      </div>
    </section>
  );
}

function AboutSection({ about }) {
  return (
    <section className="about-section container reveal" id="om">
      <div className="about-copy">
        <span className="eyebrow">Om meg</span>
        <h2>{about.title}</h2>
        {about.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      <div className="about-card">
        <img src={about.image} alt="Raluca Moldovan" loading="lazy" />
      </div>
    </section>
  );
}

function ContactSection({ company, contact }) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    message: '',
  });

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  function submit(event) {
    event.preventDefault();
    trackLeadSubmit('contact_form');
    const body = [
      `Navn: ${form.name}`,
      `E-post: ${form.email}`,
      `Telefonnummer: ${form.phone}`,
      '',
      form.message,
    ].join('\n');
    window.location.href = `mailto:${contact.email}?subject=${encodeURIComponent(
      `Kontakt fra ${form.name || 'vaskmedmeg.no'}`,
    )}&body=${encodeURIComponent(body)}`;
  }

  return (
    <section className="contact-section reveal" id="kontakt">
      <div className="container contact-grid">
        <div>
          <span className="eyebrow">Kontakt</span>
          <h2>Kontakt</h2>
          <p>
            Handelsnavn: {company.legalName}
            <br />
            Org nr: {company.orgNr}
            <br />
            Adresse: {contact.address}
            <br />
            Telefonnummer: {contact.phone}
            <br />
            E-postadresse: {contact.email}
          </p>
          <p>Her kan du legge igjen inntrykk, kommentarer eller spørsmål.</p>
          <p>Du kan også skrive til meg på Instagram @vaskmedmeg.</p>
        </div>

        <form className="contact-form" onSubmit={submit}>
          <div className="form-row">
            <input required placeholder="Navn" value={form.name} onChange={update('name')} />
            <input required type="email" placeholder="E-post *" value={form.email} onChange={update('email')} />
          </div>
          <input placeholder="Telefonnummer" value={form.phone} onChange={update('phone')} />
          <textarea required placeholder="Kommentar" value={form.message} onChange={update('message')} />
          <button className="btn btn-mint" type="submit">
            Send

          </button>
        </form>
      </div>
    </section>
  );
}

function CartDrawer({
  open,
  items,
  total,
  quote,
  quoteLoading,
  appliedCode,
  codeError,
  onApplyCode,
  onRemoveCode,
  freeShippingThreshold,
  mailHref,
  customerDefaults,
  signedIn,
  siteProfile,
  loyalty,
  usePointsEnabled,
  onToggleUsePoints,
  checkoutStatus,
  onClose,
  onQty,
  onCheckout,
  onOpenAccount,
  config,
}) {
  const entered = useEnterAnimation();
  const [codeInput, setCodeInput] = useState(appliedCode || '');
  const [customer, setCustomer] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    note: '',
    paymentMethod: 'vipps',
  });

  useEffect(() => {
    setCodeInput(appliedCode || '');
  }, [appliedCode]);

  const busy = checkoutStatus.type === 'loading';
  const vippsActive = config ? config.vippsEnabled !== false : true;
  const stripeActive = config ? config.stripeEnabled !== false : true;
  const bankActive = config ? config.bankTransferEnabled !== false : true;

  // Auto select first active method
  useEffect(() => {
    if (!vippsActive && customer.paymentMethod === 'vipps') {
      if (stripeActive) setCustomer((c) => ({ ...c, paymentMethod: 'stripe' }));
      else if (bankActive) setCustomer((c) => ({ ...c, paymentMethod: 'bank_transfer' }));
    }
  }, [vippsActive, stripeActive, bankActive, customer.paymentMethod]);

  useEffect(() => {
    if (!open) return;
    setCustomer((current) => ({
      ...current,
      name: customerDefaults?.name || current.name,
      email: customerDefaults?.email || current.email,
      phone: customerDefaults?.phone || current.phone,
      address: customerDefaults?.address || current.address,
    }));
  }, [customerDefaults?.address, customerDefaults?.email, customerDefaults?.name, customerDefaults?.phone, open]);

  function update(field) {
    return (event) => setCustomer((current) => ({ ...current, [field]: event.target.value }));
  }

  function handleCodeSubmit(event) {
    event.preventDefault();
    const cleaned = codeInput.trim().toUpperCase();
    if (!cleaned) return;
    onApplyCode(cleaned);
  }

  function submit(event) {
    event.preventDefault();
    if (!customer.paymentMethod) {
      alert('Vennligst velg en betalingsmåte.');
      return;
    }
    onCheckout(customer);
  }

  const subtotal = Number(quote?.subtotal ?? total ?? 0);
  const discountTotal = Number(quote?.discountTotal ?? 0);
  const shippingFee = Number(quote?.shippingFee ?? 0);
  const grandTotal = Number(quote?.total ?? total ?? 0);
  const threshold = Number(quote?.freeShippingThreshold ?? freeShippingThreshold ?? 0);
  const afterDiscount = Math.max(0, subtotal - discountTotal);
  const freeShipUnlocked = shippingFee === 0 || (threshold > 0 && afterDiscount >= threshold);
  const freeShipRemaining = threshold > 0 ? Math.max(0, Math.ceil(threshold - afterDiscount)) : 0;
  const freeShipProgress = threshold > 0 ? Math.min(100, Math.round((afterDiscount / threshold) * 100)) : 100;
  const appliedDiscounts = Array.isArray(quote?.appliedDiscounts) ? quote.appliedDiscounts : [];

  // Vaskmedmeg Club (Loyalty & Streak)
  const loyaltyEnabled = Boolean(loyalty?.enabled);
  const userPoints = Math.max(0, Math.floor(Number(siteProfile?.points ?? 0) || 0));
  const userStreak = Math.max(0, Math.floor(Number(siteProfile?.streakCount ?? 0) || 0));
  const minRedeemPoints = Number(loyalty?.minRedeemPoints ?? 250);
  const minOrderForRedeem = Number(loyalty?.minOrderForRedeem ?? 599);
  const pointsPerNok = Number(loyalty?.pointsPerNok ?? 0.1);
  const matchedTier = useMemo(() => {
    if (quote?.loyaltyTier) return quote.loyaltyTier;
    const tiers = Array.isArray(loyalty?.tiers) ? loyalty.tiers : [];
    return (
      tiers
        .filter((t) => t && t.active !== false && userStreak >= Number(t.minStreak ?? 0))
        .sort((a, b) => Number(b.minStreak ?? 0) - Number(a.minStreak ?? 0))[0] || null
    );
  }, [quote?.loyaltyTier, loyalty?.tiers, userStreak]);

  const loyaltyDiscount = Number(quote?.loyaltyDiscount ?? 0);
  const hasLoyaltyInApplied = appliedDiscounts.some(
    (d) => d.kind === 'loyalty' || d.kind === 'points' || d.kind === 'streak_tier',
  );
  const previewPointsEarned =
    Number(quote?.pointsEarned ?? 0) > 0
      ? Number(quote.pointsEarned)
      : Math.max(0, Math.floor(afterDiscount * pointsPerNok));

  const loyaltyHint = (() => {
    if (!loyaltyEnabled || !signedIn) return '';
    const reason = String(quote?.loyaltyBlockedReason || '').toLowerCase();
    if (reason === 'not_combinable' || reason === 'stacked_with_promo') {
      return 'Kan ikke kombineres med Happy Hour eller rabattkode.';
    }
    if (reason === 'subscription_required') {
      return 'Krever aktivt Vaskmedmeg-abonnement for innløsning.';
    }
    if (reason === 'min_order' || (usePointsEnabled && minOrderForRedeem > 0 && subtotal < minOrderForRedeem)) {
      const missing = Math.max(1, Math.ceil(minOrderForRedeem - subtotal));
      return `Legg til ${missing.toLocaleString('nb-NO')} kr til for å bruke poeng.`;
    }
    if (reason === 'min_points' || (userPoints < minRedeemPoints && minRedeemPoints > 0)) {
      return `Du trenger minst ${minRedeemPoints.toLocaleString('nb-NO')} poeng for å løse inn.`;
    }
    return '';
  })();
  const canTogglePoints = userPoints >= minRedeemPoints || usePointsEnabled;

  return (
    <aside className={`cart-drawer ${open ? 'open' : ''} ${entered ? 'entered' : ''}`} aria-hidden={!open} onClick={onClose}>
      <div className="cart-panel" onClick={(event) => event.stopPropagation()}>
        <div className="cart-head">
          <h2>Handlekurv</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Lukk handlekurv">
            <X width={19} height={19} />
          </button>
        </div>

        {checkoutStatus.message && (
          <p className={`checkout-status ${checkoutStatus.type}`}>{checkoutStatus.message}</p>
        )}

        {items.length === 0 ? (
          <div className="empty-cart-block">
            <p className="empty-cart">Handlekurven er tom.</p>
            <button className="btn btn-mint btn-wide" type="button" onClick={onClose}>
              Fortsett å handle
            </button>
            {!signedIn && (
              <button className="btn btn-outline btn-wide" type="button" onClick={onOpenAccount}>
                Logg inn / opprett konto
              </button>
            )}
          </div>
        ) : (
          <>
            {threshold > 0 && (
              <div className={`free-ship-banner ${freeShipUnlocked ? 'is-unlocked' : ''}`}>
                <p className="free-ship-text">
                  {freeShipUnlocked
                    ? '🎉 Du har fått fri frakt!'
                    : `🚚 Legg til ${freeShipRemaining.toLocaleString('nb-NO')} kr til for fri frakt!`}
                </p>
                <div className="free-ship-track" role="progressbar" aria-valuenow={freeShipProgress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="free-ship-fill" style={{ width: `${freeShipUnlocked ? 100 : freeShipProgress}%` }} />
                </div>
              </div>
            )}

            <div className="cart-lines">
              {items.map((item) => (
                <div className="cart-line" key={item.id}>
                  <img src={item.image} alt="" />
                  <div>
                    <h3>{item.title}</h3>
                    <p>{item.price}</p>
                    <div className="mini-qty">
                      <button type="button" onClick={() => onQty(item.id, item.qty - 1)} aria-label="Senk antall">
                        <Minus width={13} height={13} />
                      </button>
                      <span>{item.qty}</span>
                      <button type="button" onClick={() => onQty(item.id, item.qty + 1)} aria-label="Øk antall">
                        <Plus width={13} height={13} />
                      </button>
                    </div>
                  </div>
                  <strong>{lineTotal(item)}</strong>
                </div>
              ))}
            </div>

            {/* Vaskmedmeg Club (Loyalty & Streak) */}
            {loyaltyEnabled && signedIn && (
              <div className="cart-loyalty-box">
                <div className="cart-loyalty-head">
                  <div className="cart-loyalty-stats">
                    <strong>
                      🔥 {userPoints.toLocaleString('nb-NO')} poeng • {userStreak} dager streak
                    </strong>
                    {matchedTier && (
                      <span className="cart-loyalty-tier">
                        {matchedTier.badge || matchedTier.name}
                      </span>
                    )}
                  </div>
                </div>

                <label className={`cart-loyalty-toggle ${!canTogglePoints ? 'is-disabled' : ''}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(usePointsEnabled)}
                    disabled={!canTogglePoints || quoteLoading}
                    onChange={(e) => onToggleUsePoints?.(e.target.checked)}
                  />
                  <span>
                    Bruk mine poeng
                    {quote?.pointsUsed > 0 && (
                      <strong> (−{quote.pointsUsed.toLocaleString('nb-NO')} poeng)</strong>
                    )}
                  </span>
                </label>

                {loyaltyHint && <p className="cart-loyalty-hint">{loyaltyHint}</p>}

                {previewPointsEarned > 0 && (
                  <p className="cart-loyalty-earn">
                    ✨ +{previewPointsEarned.toLocaleString('nb-NO')} poeng på denne ordren
                  </p>
                )}
              </div>
            )}

            {loyaltyEnabled && !signedIn && (
              <div className="cart-loyalty-teaser">
                <p>
                  🔥 Har du Vaskmedmeg-appen? Logg inn for å bruke poengene dine
                  {previewPointsEarned > 0
                    ? ` og tjene +${previewPointsEarned.toLocaleString('nb-NO')} poeng!`
                    : '!'}
                </p>
                <button type="button" className="btn btn-outline btn-sm" onClick={onOpenAccount}>
                  Logg inn
                </button>
              </div>
            )}

            {/* Discount code input */}
            <div className="cart-promo-box">
              <form className="cart-promo-form" onSubmit={handleCodeSubmit}>
                <input
                  type="text"
                  placeholder="Rabattkode"
                  aria-label="Rabattkode"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                />
                <button type="submit" className="btn btn-outline btn-sm" disabled={quoteLoading || !codeInput.trim()}>
                  {quoteLoading ? '...' : 'Bruk'}
                </button>
              </form>
              {appliedCode && !codeError && (
                <div className="cart-promo-chip">
                  <span>🎟️ {appliedCode}</span>
                  <button type="button" onClick={onRemoveCode} aria-label="Fjern rabattkode">
                    <X width={14} height={14} />
                  </button>
                </div>
              )}
              {codeError && <p className="cart-promo-error" role="alert">{codeError}</p>}
            </div>

            {/* Live Price Breakdown */}
            <div className="cart-breakdown">
              <div className="cart-breakdown-row">
                <span>Delsum</span>
                <span>{formatKr(subtotal)}</span>
              </div>
              {appliedDiscounts.length > 0 ? (
                appliedDiscounts.map((disc, idx) => (
                  <div className="cart-breakdown-row is-discount" key={disc.id || disc.code || idx}>
                    <span>{disc.title || disc.badge || disc.code || 'Rabatt'}</span>
                    <span>-{formatKr(disc.amount ?? disc.discount ?? 0)}</span>
                  </div>
                ))
              ) : discountTotal > 0 && loyaltyDiscount <= 0 ? (
                <div className="cart-breakdown-row is-discount">
                  <span>Rabatt</span>
                  <span>-{formatKr(discountTotal)}</span>
                </div>
              ) : null}
              {loyaltyDiscount > 0 && !hasLoyaltyInApplied && (
                <div className="cart-breakdown-row is-discount is-loyalty">
                  <span>🔥 Poeng &amp; VIP-rabatt</span>
                  <span>−{formatKr(loyaltyDiscount)}</span>
                </div>
              )}
              <div className="cart-breakdown-row">
                <span>Frakt</span>
                <span className={shippingFee === 0 ? 'is-free-ship' : ''}>
                  {shippingFee === 0 ? 'Gratis' : formatKr(shippingFee)}
                </span>
              </div>
              <div className="cart-total">
                <span>Totalsum</span>
                <strong>{formatKr(grandTotal)}</strong>
              </div>
            </div>

            {signedIn ? (
              <p className="cart-auth-note">Du er logget inn. Opplysningene dine er forhåndsutfylt.</p>
            ) : (
              <p className="cart-auth-note">
                Har du konto?{' '}
                <button className="text-link-btn" type="button" onClick={onOpenAccount}>
                  Logg inn her
                </button>
                .
              </p>
            )}
            <form className="checkout-form" onSubmit={submit}>
              <input required placeholder="Navn" value={customer.name} onChange={update('name')} />
              <input required type="email" placeholder="E-post" value={customer.email} onChange={update('email')} />
              <input required placeholder="Telefonnummer" value={customer.phone} onChange={update('phone')} />
              <input required placeholder="Adresse" value={customer.address} onChange={update('address')} />
              <textarea placeholder="Kommentar til bestilling" value={customer.note} onChange={update('note')} />

              <div className="payment-selector">
                <span className="payment-option-label">Velg betalingsmåte:</span>
                <div className="payment-options">
                  {vippsActive && (
                    <button type="button" className={`payment-btn ${customer.paymentMethod === 'vipps' ? 'selected' : ''}`} onClick={() => setCustomer(c => ({ ...c, paymentMethod: 'vipps' }))}>
                      <span className="payment-btn-meta">
                        <strong>Vipps MobilePay</strong>
                        <span>Rask betaling via Stripe Checkout</span>
                      </span>
                    </button>
                  )}
                  {stripeActive && (
                    <button type="button" className={`payment-btn ${customer.paymentMethod === 'stripe' ? 'selected' : ''}`} onClick={() => setCustomer(c => ({ ...c, paymentMethod: 'stripe' }))}>
                      <span className="payment-btn-meta">
                        <strong>Kort / Klarna</strong>
                        <span>Visa, Mastercard, Apple Pay</span>
                      </span>
                    </button>
                  )}
                  {bankActive && (
                    <button type="button" className={`payment-btn ${customer.paymentMethod === 'bank_transfer' ? 'selected' : ''}`} onClick={() => setCustomer(c => ({ ...c, paymentMethod: 'bank_transfer' }))}>
                      <span className="payment-btn-meta">
                        <strong>Bankoverføring</strong>
                        <span>Faktura / Nettbank overføring</span>
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {(customer.paymentMethod === 'stripe' || customer.paymentMethod === 'vipps') && (stripeActive || vippsActive) && (
                <div className="payment-details-box payment-safe-note">
                  <p style={{ margin: 0 }}>
                    🔒 Du sendes trygt videre til Stripe Checkout hvor du betaler med Kort, Vipps eller Klarna.
                  </p>
                </div>
              )}

              {customer.paymentMethod === 'bank_transfer' && bankActive && (
                <div className="payment-details-box">
                  <p style={{ margin: 0 }}>Innbetaling gjøres til konto: <strong>{config?.bankAccount || '1234.56.78901'}</strong></p>
                  <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: 'var(--muted)' }}>KID genereres automatisk etter at bestillingen er registrert.</p>
                </div>
              )}

              <button className="btn btn-mint btn-wide" type="submit" disabled={busy}>
                {busy
                  ? 'Behandler betaling...'
                  : customer.paymentMethod === 'vipps'
                    ? 'Gå til betaling (Vipps)'
                    : customer.paymentMethod === 'stripe'
                      ? 'Gå til trygg betaling'
                      : 'Send bestilling'}
              </button>
            </form>
            <a className="cart-mail-link" href={mailHref}>
              Send handlekurv på e-post i stedet
            </a>
            <p className="cart-note">Trygg handel hos Vaskmedmeg AS.</p>
          </>
        )}
      </div>
    </aside>
  );
}

function SiteFooter({ company, contact }) {
  const year = new Date().getFullYear();
  const [newsletterStatus, setNewsletterStatus] = useState(() => new URLSearchParams(window.location.search).get('newsletter') === 'confirmed' ? 'Takk! Bekreftelsen er registrert hos Brevo.' : '');
  const [newsletterBusy, setNewsletterBusy] = useState(false);
  const [newsletterError, setNewsletterError] = useState(false);

  async function requestNewsletter(event) {
    event.preventDefault();
    if (newsletterBusy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setNewsletterBusy(true);
    setNewsletterError(false);
    try {
      const result = await subscribeNewsletter({ email: data.get('email'), consent: data.get('consent') === 'on', website: data.get('website') });
      setNewsletterStatus(result.confirmationAvailable
        ? 'Takk! Hvis adressen ikke allerede er bekreftet, får du en e-post med en bekreftelseslenke. Sjekk også søppelpost.'
        : 'Påmeldingen er lagret. Du får en bekreftelsesmail når nyhetsbrevet åpner. Ingen nyhetsbrev sendes før du bekrefter.');
      form.reset();
      trackNewsletterSignup();
    } catch (error) {
      setNewsletterError(true);
      setNewsletterStatus(error.message || 'Noe gikk galt. Prøv igjen senere.');
    } finally { setNewsletterBusy(false); }
  }

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-newsletter" id="newsletter">
          <div>
            <span className="eyebrow">Litt inspirasjon i hverdagen</span>
            <h2>Gode råd. Små forandringer.</h2>
            <p>Be om vasketips og nyheter fra Raluca på e-post.</p>
          </div>
          <form className="newsletter" onSubmit={requestNewsletter} aria-busy={newsletterBusy}>
            <label htmlFor="newsletter-email">E-postadressen din</label>
            <div className="newsletter-controls">
              <input id="newsletter-email" name="email" type="email" placeholder="deg@eksempel.no" autoComplete="email" maxLength={254} required disabled={newsletterBusy} />
              <button className="btn" type="submit" disabled={newsletterBusy}>{newsletterBusy ? 'Lagrer...' : 'Meld meg på'}</button>
            </div>
            <label className="newsletter-consent"><input type="checkbox" name="consent" required disabled={newsletterBusy} /><span>Ja, jeg vil ha vasketips og nyheter på e-post. Jeg kan melde meg av når som helst. <a href="#privacy">Personvern</a></span></label>
            <div className="newsletter-honeypot" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            <p className={`newsletter-status ${newsletterError ? 'is-error' : ''}`} role={newsletterError ? 'alert' : 'status'}>{newsletterStatus || 'Bekreft via e-post. Avmelding finnes i hvert nyhetsbrev.'}</p>
          </form>
        </div>
        <div className="footer-top">
        <div className="footer-brand">
          <a className="footer-wordmark" href="#start">{company.name}</a>
          <p>{company.tagline}</p>
          <p className="footer-address">{contact.address}</p>
          {contact.instagram && <a className="underlined-link" href={contact.instagram} target="_blank" rel="noopener noreferrer">Instagram</a>}
        </div>
        <nav className="footer-links" aria-label="Utforsk nettsiden">
          <h3>Utforsk</h3>
          {navItems.map((item) => (
            <a key={item.href} href={item.href}>{item.label}</a>
          ))}
          <a href="#app">Vaskmedmeg App</a>
        </nav>
        <nav className="footer-links" aria-label="Kontakt og hjelp">
          <h3>La oss snakkes</h3>
          <a href={`mailto:${contact.email}`}>{contact.email}</a>
          <a href={contact.phoneHref}>{contact.phone}</a>
          <a href="#kontakt">Send en melding</a>
          <a href="#faq">Ofte stilte spørsmål</a>
        </nav>
        </div>
        <div className="footer-bottom">
          <span>© {year} {company.legalName} · Org nr. {company.orgNr}</span>
          <nav aria-label="Juridisk informasjon">
            <a href="#terms">Vilkår</a>
            <a href="#privacy">Personvern</a>
            <a href="#cookies">Informasjonskapsler</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}

/* -----------------------------------------------------------------------------
   Custom Presentation Pages (Clean Mama inspired Warm Aesthetics)
----------------------------------------------------------------------------- */

function ProductDetailPage({ productId, products, onAdd, onBack, activePromotions = [] }) {
  const product = products.find((p) => p.id === productId);
  const [qty, setQty] = useState(1);
  const [selectedOption, setSelectedOption] = useState('');

  useEffect(() => {
    setSelectedOption(product?.options?.[0] || '');
    setQty(1);
  }, [product]);

  useEffect(() => {
    if (!product?.id) return;
    recordShopEvent('product_view', {
      productId: product.id,
      title: product.title,
      category: product.category || '',
    });
  }, [product?.id]);

  if (!product) {
    return (
      <div className="container subpage-container">
        <button type="button" className="subpage-back" onClick={onBack}>
          ← Tilbake til forsiden
        </button>
        <h2>Produktet ble ikke funnet</h2>
      </div>
    );
  }

  const promo = getProductPromoPrice(product, activePromotions);
  const displayPrice = promo ? promo.formattedDiscounted : product.price;
  const displayCompare = promo ? promo.formattedOriginal : product.compareAt;
  const displayBadge = promo ? `⚡ ${promo.badge}` : product.badge;

  function handleAddToCart() {
    onAdd({
      ...product,
      selectedOption
    }, qty);
  }

  return (
    <div className="container subpage-container product-detail-page">
      <button type="button" className="subpage-back" onClick={onBack}>
        Tilbake til butikken
      </button>

      <div className="product-detail-layout">
        <div className="product-gallery">
          <img src={product.image} alt={product.title} />
        </div>

        <div className="product-info-panel">
          <span className="eyebrow">{product.category}</span>
          <h1>{product.title}</h1>
          <p className="subtitle">{product.subtitle}</p>

          <div className="price-row">
            <span className="sale-price">{displayPrice}</span>
            {displayCompare && <span className="compare-price">{displayCompare}</span>}
            {displayBadge && <span className={`sale-badge ${promo ? 'is-promo' : ''}`}>{displayBadge}</span>}
          </div>

          <p className="tax-note">Inkludert mva. Frakt beregnes ved kassen.</p>
          <p className="product-description">{product.description}</p>

          {product.options?.length > 0 && (
            <div className="product-options-selector">
              <label htmlFor="product-option">Farge / variant</label>
              <select id="product-option" value={selectedOption} onChange={(event) => setSelectedOption(event.target.value)}>
                {product.options.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </div>
          )}

          <div className="purchase-row">
            <QuantityControl id="detail-qty" qty={qty} onChange={setQty} />
            <button className="btn btn-solid" type="button" onClick={handleAddToCart} disabled={product.inventory === 0}>
              <ShoppingBag width={18} height={18} />{product.inventory === 0 ? 'Utsolgt' : 'Legg i handlekurv'}
            </button>
          </div>

          {product.details?.length > 0 && (
            <div className="product-benefits">
              <h2>Godt å vite</h2>
              <ul className="detail-list">
                {product.details.map((detail) => (
                  <li key={detail}>
                    <Check width={16} height={16} />
                    {detail}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <section className="product-help">
        <div><h2>Usikker på hva du trenger?</h2><p>Spør Raluca om produkter og gode vaskerutiner.</p></div>
        <a className="btn btn-outline" href="#kontakt">Ta kontakt</a>
      </section>
    </div>
  );
}

function BlogListPage({ posts, onBack }) {
  const [selectedCat, setSelectedCat] = useState('Alle');
  const cats = ['Alle', ...new Set((posts || []).map((p) => p.category).filter(Boolean))];

  const filtered = posts.filter((p) => selectedCat === 'Alle' || p.category === selectedCat);

  return (
    <div className="container subpage-container">
      <button type="button" className="subpage-back" onClick={onBack}>
        ← Hjem
      </button>

      <div className="section-title left">
        <span className="eyebrow">Inspirasjon & tips</span>
        <h2>Vaskebloggen</h2>
        <p>Enkle og realistiske vaskerutiner som gjør hverdagen lettere.</p>
      </div>

      <div className="blog-categories">
        {cats.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`blog-cat-btn ${selectedCat === cat ? 'active' : ''}`}
            onClick={() => setSelectedCat(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p>Ingen artikler i denne kategorien ennå.</p>
      ) : (
        <div className="blog-catalog-grid">
          {filtered.map((post) => (
            <article className="blog-card" key={post.id || post.title}>
              <img src={post.image} alt={post.title} loading="lazy" />
              <div>
                <span className="eyebrow">{post.category}</span>
                <h3>
                  <a href={blogHref(post)}>{post.title}</a>
                </h3>
                <time style={{ display: 'block', fontSize: '0.85rem', color: 'var(--muted)', marginBottom: 12 }}>
                  {post.createdAtMillis ? new Date(post.createdAtMillis).toLocaleDateString('nb-NO') : post.date}
                </time>
                <p style={{ fontSize: '0.95rem', color: 'var(--muted)' }}>{post.excerpt}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function BlogPostPage({ slug, posts, onBack }) {
  const post = posts.find((p) => p.slug === slug);

  if (!post) {
    return (
      <div className="container subpage-container">
        <button type="button" className="subpage-back" onClick={onBack}>
          ← Tilbake til bloggen
        </button>
        <h2>Artikkelen ble ikke funnet</h2>
      </div>
    );
  }

  return (
    <div className="container subpage-container">
      <button type="button" className="subpage-back" onClick={onBack}>
        ← Tilbake til bloggen
      </button>

      <article className="blog-reader">
        <div className="blog-reader-meta">
          <span>{post.category}</span> · <time>{post.createdAtMillis ? new Date(post.createdAtMillis).toLocaleDateString('nb-NO') : post.date}</time>
        </div>
        <h1 className="blog-reader-title">{post.title}</h1>

        <img src={post.image} alt={post.title} />

        {post.content ? <div className="blog-reader-content" dangerouslySetInnerHTML={{ __html: String(post.content).replace(/\n/g, '<br />') }} /> : <p className="blog-reader-content">{post.excerpt}</p>}
      </article>
    </div>
  );
}

function LegalPage({ title, type, onBack }) {
  return (
    <div className="container subpage-container legal-page">
      <button type="button" className="subpage-back" onClick={onBack}>
        ← Hjem
      </button>

      <h2>{title}</h2>
      <p style={{ color: 'var(--muted)', fontSize: '0.9rem', marginBottom: 24 }}>Sist oppdatert: Juni 2026</p>

      {type === 'terms' && (
        <div>
          <h3>1. Om nettstedet</h3>
          <p>Nettstedet vaskmedmeg.no eies og drives av VASKMEDMEG AS (org.nr. 926 839 640). Ved å handle i vår nettbutikk eller laste ned våre gratis ressurser, godtar du disse vilkårene.</p>
          <h3>2. Betaling og levering</h3>
          <p>Vi støtter betaling med Vipps, kredittkort (Stripe), samt manuell bankoverføring. Varene sendes innen 1-3 virkedager med Posten/Bring. Fraktkostnader spesifiseres i kassen.</p>
          <h3>3. Angrerett og reklamasjon</h3>
          <p>Du har 14 dagers angrerett etter norsk lov. Varen må returneres i ubrukt og original stand.</p>
        </div>
      )}

      {type === 'privacy' && (
        <div>
          <h3>1. Behandling av personopplysninger</h3>
          <p>Vi tar ditt personvern på alvor. Vi lagrer dine kundeopplysninger (navn, e-post, telefon og adresse) kun for å kunne behandle din bestilling og gi deg tilgang til våre tjenester.</p>
          <h3>2. Tredjeparter</h3>
          <p>Vi bruker nødvendige partnere for betalingsformidling (Vipps, Stripe), frakt (Posten), lagring (Google Firebase) og nyhetsbrev (Brevo).</p>
          <h3>3. Nyhetsbrev</h3>
          <p>Når du melder deg på, lagrer vi e-postadressen din, tidspunktet og versjonen av samtykket i Firebase. Brevo brukes til bekreftelse, utsending, avmelding og kampanjestatistikk. Du mottar ikke nyhetsbrev før du har bekreftet påmeldingen. Du kan melde deg av via lenken i hver e-post eller kontakte oss for innsyn og sletting. Avmeldte adresser beholdes som en sperreliste for å unngå nye utsendinger.</p>
        </div>
      )}

      {type === 'cookies' && (
        <div>
          <h3>1. Hva er informasjonskapsler?</h3>
          <p>Cookies er små tekstfiler som lagres i din nettleser for å huske innstillinger, handlekurv og måle trafikk via Google Analytics.</p>
          <h3>2. Samtykke</h3>
          <p>Når du aksepterer cookies via vår samtykkebanner, tillater du oss å samle inn anonymisert statistikk. Du kan når som helst trekke samtykket ved å slette cookies i din nettleser.</p>
        </div>
      )}
    </div>
  );
}

function FAQView({ onBack }) {
  const [openIndex, setOpenIndex] = useState(null);

  const faqs = [
    {
      q: 'Hvordan vasker jeg mikrofiberklutene?',
      a: 'Vask dem på 60 grader i vaskemaskin. Ikke bruk skyllemiddel (tøymykner), da dette tetter mikrofibrene. De kan tørkes i tørketrommel på lav varme, men lufttørking er best.'
    },
    {
      q: 'Er leveringstiden rask?',
      a: 'Ja, vi sender alle pakker fra vårt lager i Mosby innen 1-3 virkedager. Du vil motta sporingsnummer på e-post så snart pakken er sendt.'
    },
    {
      q: 'Kan jeg bruke universalstein på koketopp?',
      a: 'Ja, universalstein er perfekt for koketopper, servant, fliser og glassdører i dusjen. Påfør med en fuktig svamp, vask og skyll grundig med vann.'
    },
    {
      q: 'Hva inneholder ukentlig vaskeplan?',
      a: 'Planen deler husets oppgaver opp i små, daglige gjøremål slik at du unngår store skippertak i helgene. Det tar vanligvis kun 15-20 minutter om dagen!'
    }
  ];

  return (
    <div className="container subpage-container legal-page">
      <button type="button" className="subpage-back" onClick={onBack}>
        ← Hjem
      </button>

      <div className="section-title left">
        <span className="eyebrow">Hjelp & kundeservice</span>
        <h2>Ofte stilte spørsmål (FAQ)</h2>
        <p>Her finner du raskt svar på det de fleste lurer på om produktene våre, frakt og rutiner.</p>
      </div>

      <div className="faq-list">
        {faqs.map((faq, index) => (
          <div key={index} className="faq-item">
            <button
              type="button"
              className="faq-question"
              onClick={() => setOpenIndex(openIndex === index ? null : index)}
            >
              <span>{faq.q}</span>
              <span>{openIndex === index ? '−' : '+'}</span>
            </button>
            {openIndex === index && (
              <div className="faq-answer">
                <p style={{ margin: 0, lineHeight: 1.6 }}>{faq.a}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Order Success View ──────────────────────────────────────────────────── */
function OrderSuccessView({ onBack }) {
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get('order_id') || '';

  useEffect(() => {
    const pending = sessionStorage.getItem('pendingPurchase');
    if (pending) {
      try {
        const data = JSON.parse(pending);
        if (data.orderId === orderId || !orderId) {
          trackPurchase(data.orderId, data.total, data.items, data.method || 'stripe');
          recordShopEvent('order_paid_tracked', { orderId: data.orderId, total: data.total });
        }
      } catch (e) {
        console.error('Failed to parse pending purchase tracking data:', e);
      } finally {
        sessionStorage.removeItem('pendingPurchase');
      }
    }
  }, [orderId]);

  return (
    <div className="container subpage-container legal-page" style={{ display: 'flex', justifyContent: 'center', padding: '60px 20px', minHeight: '55vh' }}>
      <div className="card" style={{ maxWidth: 520, width: '100%', padding: '40px 30px', textAlign: 'center', background: '#fff', borderRadius: 'var(--radius)', border: '1px solid var(--line)', boxShadow: 'var(--shadow-sm)', margin: 'auto' }}>
        <div style={{ fontSize: '4.5rem', marginBottom: 20 }}>🎉</div>
        <h2 style={{ fontFamily: 'Lora, serif', fontSize: '2.1rem', color: '#1d3326', margin: '0 0 16px' }}>Tusen takk for din bestilling!</h2>
        <p style={{ fontSize: '1.05rem', color: 'var(--ink-soft)', lineHeight: '1.6', margin: '0 0 28px' }}>
          Betalingen din har blitt godkjent. Din bestilling {orderId && <strong>#{orderId.slice(0, 8)}</strong>} er registrert, og vi vil behandle den så snart som mulig.
        </p>
        <button type="button" className="btn btn-solid btn-wide" onClick={onBack} style={{ fontSize: '1.05rem', minHeight: 48 }}>
          Fortsett å handle
        </button>
      </div>
    </div>
  );
}
