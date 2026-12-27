// Google Tracking (GA4, GTM, Google Ads) module for vaskmedmeg.no.
// Respects GDPR/EEA cookie consent states saved in localStorage.

let trackingInitialized = false;

export function initTracking(measurementId, gtmId) {
  if (typeof window === 'undefined') return;
  const accepted = localStorage.getItem('cookiesAccepted') === 'true';
  if (!accepted || trackingInitialized) return;

  const id = measurementId || 'G-5KXERDYQPM'; // fallback defaults

  // Injects GTM script if active
  if (gtmId) {
    (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
    new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
    j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
    'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
    })(window,document,'script','dataLayer',gtmId);
  }

  // Injects GA4 script
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer || [];
  window.gtag = function() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', id, { page_path: window.location.hash || '/' });

  trackingInitialized = true;
  console.log('[Analytics] GA4/GTM initialized with ID:', id);
}

export function trackEvent(name, params = {}) {
  if (typeof window === 'undefined') return;
  
  // Always log to console in development
  console.log(`[Analytics Event] ${name}:`, params);
  
  if (window.gtag) {
    window.gtag('event', name, params);
  }
  if (window.dataLayer) {
    window.dataLayer.push({ event: name, ...params });
  }
}

export function trackPageView(path, title) {
  trackEvent('page_view', {
    page_path: path || window.location.hash || '/',
    page_title: title || document.title,
  });
}

export function trackCtaClick(buttonText, href) {
  trackEvent('cta_click', {
    button_text: buttonText,
    link_url: href,
  });
}

export function trackNewsletterSignup() {
  trackEvent('newsletter_signup');
}

export function trackLeadSubmit(formName) {
  trackEvent('lead_form_submit', { form_name: formName });
}

export function trackCheckoutStarted(items, total) {
  trackEvent('begin_checkout', {
    value: Number(total),
    currency: 'NOK',
    items: items.map((item) => ({
      item_id: item.id,
      item_name: item.title,
      price: Number(item.priceValue || 0),
      quantity: Number(item.qty || 1),
    })),
  });
}

export function trackPurchase(orderId, total, items, method) {
  trackEvent('purchase', {
    transaction_id: orderId,
    value: Number(total),
    currency: 'NOK',
    payment_type: method,
    items: items.map((item) => ({
      item_id: item.productId || item.id,
      item_name: item.title,
      price: Number(item.price || item.priceValue || 0),
      quantity: Number(item.qty || 1),
    })),
  });
}
