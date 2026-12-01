/**
 * Google Analytics (GA4 via gtag.js) E-Commerce Tracking Utility
 *
 * Uses the global `window.gtag` loaded in index.html (Measurement ID: G-H2BSJL8Y16).
 */

export interface GaProductInput {
  id: string | number;
  sku?: string;
  name: string;
  price: string | number;
  quantity?: number;
  selectedSize?: string;
  selectedColor?: string;
  category?: string;
}

export interface GaItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
  item_category?: string;
  item_variant?: string;
}

/** Parse a formatted price string (e.g. "₹1,499.00") or number into a numeric value. */
export function parseNumericPrice(price: string | number | undefined): number {
  if (typeof price === 'number') {
    return Number.isFinite(price) ? price : 0;
  }
  const parsed = parseFloat(String(price || '0').replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function sendGtagEvent(eventName: string, params: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  const w = window as Window & { gtag?: (...args: unknown[]) => void };
  if (typeof w.gtag === 'function') {
    w.gtag('event', eventName, params);
  }
}

function toGaItem(item: GaProductInput): GaItem {
  const unitPrice = parseNumericPrice(item.price);
  const quantity = Math.max(1, Number(item.quantity) || 1);
  const variant = [item.selectedSize, item.selectedColor]
    .filter((v) => v && v.toLowerCase() !== 'default')
    .join(' / ');

  return {
    item_id: String(item.sku || item.id),
    item_name: item.name,
    price: unitPrice,
    quantity,
    ...(item.category ? { item_category: item.category } : {}),
    ...(variant ? { item_variant: variant } : {}),
  };
}

/** Track GA4 `add_to_cart` event when a user adds a product to the bag. */
export function trackGaAddToCart(item: GaProductInput, currency = 'INR'): void {
  const gaItem = toGaItem(item);
  const value = Number((gaItem.price * gaItem.quantity).toFixed(2));

  sendGtagEvent('add_to_cart', {
    currency: currency || 'INR',
    value,
    items: [gaItem],
  });
}

/** Track GA4 `purchase` event after an order / payment is verified. */
export function trackGaPurchase(params: {
  transaction_id: string;
  value: number;
  currency?: string;
  shipping?: number;
  coupon?: string;
  items: GaProductInput[];
}): void {
  const gaItems = params.items.map(toGaItem);

  sendGtagEvent('purchase', {
    transaction_id: params.transaction_id,
    value: Number((params.value || 0).toFixed(2)),
    currency: params.currency || 'INR',
    ...(params.shipping !== undefined
      ? { shipping: Number(params.shipping.toFixed(2)) }
      : {}),
    ...(params.coupon ? { coupon: params.coupon } : {}),
    items: gaItems,
  });
}
