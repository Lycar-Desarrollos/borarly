/**
 * Meta Pixel (Facebook/Instagram) — helpers de seguimiento.
 *
 * El ID se lee de NEXT_PUBLIC_META_PIXEL_ID. Si no está definido, todo es no-op
 * (el sitio funciona igual, solo no se mide nada).
 *
 * Los content_ids usan product.id (ID Syscom), que es el mismo g:id del feed
 * /feed.xml y /meta-feed.xml → así Meta puede ligar cada evento con el catálogo
 * para los anuncios de catálogo Advantage+ (remarketing dinámico).
 */

export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID || '1469947638445724').trim();

type FbqFn = (...args: unknown[]) => void;

declare global {
  interface Window {
    fbq?: FbqFn;
  }
}

export type MetaEvent =
  | 'PageView'
  | 'ViewContent'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'Purchase'
  | 'Lead'
  | 'Contact'
  | 'Search';

export interface MetaItem {
  id: string;
  quantity: number;
  item_price?: number;
}

export function newEventId(prefix = 'ev'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function trackMeta(event: MetaEvent, params: Record<string, unknown> = {}, eventId?: string): void {
  if (!META_PIXEL_ID || typeof window === 'undefined' || typeof window.fbq !== 'function') return;
  try {
    if (eventId) {
      window.fbq('track', event, params, { eventID: eventId });
    } else {
      window.fbq('track', event, params);
    }
  } catch {
    // Nunca romper la tienda por un fallo de medición
  }
}

/** Parámetros estándar de comercio para Meta a partir de una lista de productos. */
export function commerceParams(items: MetaItem[], value: number, extra: Record<string, unknown> = {}) {
  return {
    content_type: 'product',
    content_ids: items.map((i) => i.id),
    contents: items.map((i) => ({ id: i.id, quantity: i.quantity, item_price: i.item_price })),
    num_items: items.reduce((s, i) => s + i.quantity, 0),
    value: Number(value.toFixed(2)),
    currency: 'MXN',
    ...extra,
  };
}
