/**
 * Meta Pixel (Facebook Pixel) Browser-Side Utility
 *
 * - Loads pixel only once using the Pixel ID from VITE_META_PIXEL_ID
 * - Tracks PageView on every route change
 * - Provides typed wrappers for all standard e-commerce events
 * - Generates unique event IDs for CAPI deduplication
 * - Reads fbp / fbc cookies for event match quality
 */

const PIXEL_ID = import.meta.env.VITE_META_PIXEL_ID as string | undefined;

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Generate a unique event ID (UUID v4-like) used for browser+CAPI deduplication */
export function generateEventId(): string {
  return 'evt_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
}

/** Read a cookie value by name */
function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : undefined;
}

/** Get Facebook browser cookie (_fbp) */
export function getFbp(): string | undefined {
  return getCookie('_fbp');
}

/** Get Facebook click ID cookie (_fbc) */
export function getFbc(): string | undefined {
  // Try cookie first, then URL param fbclid
  const cookie = getCookie('_fbc');
  if (cookie) return cookie;
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fbclid = params.get('fbclid');
    if (fbclid) return `fb.1.${Date.now()}.${fbclid}`;
  }
  return undefined;
}

// ─── Pixel Initialization ─────────────────────────────────────────────────────

let pixelInitialized = false;

export function initMetaPixel(): void {
  if (pixelInitialized) return;
  if (!PIXEL_ID) {
    if (import.meta.env.DEV) {
      console.warn('[MetaPixel] VITE_META_PIXEL_ID is not set. Pixel will not load.');
    }
    return;
  }

  // Official Meta Pixel base code (inline)
  (function (f: any, b: any, e: any, v: any, n?: any, t?: any, s?: any) {
    if (f.fbq) return;
    n = f.fbq = function (...args: any[]) {
      n.callMethod ? n.callMethod.apply(n, args) : n.queue.push(args);
    };
    if (!f._fbq) f._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    t = b.createElement(e);
    t.async = true;
    t.src = v;
    s = b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t, s);
  })(
    window,
    document,
    'script',
    'https://connect.facebook.net/en_US/fbevents.js'
  );

  (window as any).fbq('init', PIXEL_ID);
  pixelInitialized = true;
}

// ─── Core tracker ─────────────────────────────────────────────────────────────

type FbqEventName = string;
type FbqParams = Record<string, any>;

function fbqTrack(eventType: 'track' | 'trackCustom', eventName: FbqEventName, params?: FbqParams, options?: { eventID?: string }): void {
  if (typeof (window as any).fbq !== 'function') return;
  if (options?.eventID) {
    (window as any).fbq(eventType, eventName, params || {}, { eventID: options.eventID });
  } else {
    (window as any).fbq(eventType, eventName, params || {});
  }
}

// ─── Standard Events ─────────────────────────────────────────────────────────

/** PageView – track on every route change */
export function trackPageView(): void {
  fbqTrack('track', 'PageView');
}

/** ViewContent – fired when a product detail page is viewed */
export function trackViewContent(params: {
  content_ids: string[];
  content_name: string;
  content_type: string;
  value: number;
  currency?: string;
  eventID?: string;
}): void {
  const { eventID, ...rest } = params;
  fbqTrack('track', 'ViewContent', { ...rest, currency: rest.currency || 'INR' }, { eventID });
}

/** Search – fired when user submits a search query */
export function trackSearch(params: { search_string: string; eventID?: string }): void {
  const { eventID, ...rest } = params;
  fbqTrack('track', 'Search', rest, { eventID });
}

/** AddToCart – fired after a successful add-to-cart */
export function trackAddToCart(params: {
  content_ids: string[];
  content_name: string;
  content_type: string;
  value: number;
  currency?: string;
  num_items?: number;
  eventID?: string;
}): void {
  const { eventID, ...rest } = params;
  fbqTrack('track', 'AddToCart', { ...rest, currency: rest.currency || 'INR' }, { eventID });
}

/** AddToWishlist */
export function trackAddToWishlist(params: {
  content_ids: string[];
  content_name: string;
  content_type: string;
  value: number;
  currency?: string;
  eventID?: string;
}): void {
  const { eventID, ...rest } = params;
  fbqTrack('track', 'AddToWishlist', { ...rest, currency: rest.currency || 'INR' }, { eventID });
}

/** InitiateCheckout – fired when user reaches the checkout page */
export function trackInitiateCheckout(params: {
  content_ids: string[];
  content_type: string;
  num_items: number;
  value: number;
  currency?: string;
  eventID?: string;
}): void {
  const { eventID, ...rest } = params;
  fbqTrack('track', 'InitiateCheckout', { ...rest, currency: rest.currency || 'INR' }, { eventID });
}

/** AddPaymentInfo – fired when user submits payment details */
export function trackAddPaymentInfo(params: {
  content_ids: string[];
  content_type: string;
  value: number;
  currency?: string;
  eventID?: string;
}): void {
  const { eventID, ...rest } = params;
  fbqTrack('track', 'AddPaymentInfo', { ...rest, currency: rest.currency || 'INR' }, { eventID });
}

/**
 * Purchase – fired after verified payment.
 * eventID MUST match the one sent via CAPI for deduplication.
 */
export function trackPurchase(params: {
  content_ids: string[];
  content_type: string;
  value: number;
  currency?: string;
  num_items: number;
  order_id?: string;
  eventID: string;
}): void {
  const { eventID, ...rest } = params;
  fbqTrack('track', 'Purchase', { ...rest, currency: rest.currency || 'INR' }, { eventID });
}

/** CompleteRegistration – fired after OTP login (new user) */
export function trackCompleteRegistration(params?: { eventID?: string }): void {
  fbqTrack('track', 'CompleteRegistration', {}, { eventID: params?.eventID });
}
