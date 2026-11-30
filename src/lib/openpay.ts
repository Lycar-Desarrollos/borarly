/**
 * @fileOverview Configuración y utilidades oficiales para la pasarela Openpay México (BBVA).
 * Soporta modo Sandbox (Certificación Técnica) y Producción.
 */

export const OPENPAY_MERCHANT_ID =
  process.env.NEXT_PUBLIC_OPENPAY_MERCHANT_ID || '';

export const OPENPAY_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_OPENPAY_PUBLIC_KEY || '';

export const OPENPAY_IS_SANDBOX =
  (process.env.NEXT_PUBLIC_OPENPAY_SANDBOX ?? 'true').toLowerCase() !== 'false';

export function getOpenpayPrivateKey(): string {
  return process.env.OPENPAY_PRIVATE_KEY || '';
}

export function getOpenpayBaseUrl(): string {
  const host = OPENPAY_IS_SANDBOX
    ? 'https://sandbox-api.openpay.mx'
    : 'https://api.openpay.mx';
  return `${host}/v1/${OPENPAY_MERCHANT_ID}`;
}

export function getOpenpayAuthHeader(): string {
  const privateKey = getOpenpayPrivateKey();
  const credentials = Buffer.from(`${privateKey}:`).toString('base64');
  return `Basic ${credentials}`;
}

export function getPaynetPdfUrl(reference: string): string {
  const dashboardHost = OPENPAY_IS_SANDBOX
    ? 'https://sandbox-dashboard.openpay.mx'
    : 'https://dashboard.openpay.mx';
  return `${dashboardHost}/paynet-pdf/${OPENPAY_MERCHANT_ID}/${encodeURIComponent(reference)}`;
}

/**
 * Traduce los códigos de error oficiales de Openpay a mensajes genéricos y seguros
 * para el comprador (sin exponer motivos sensibles bancarios ni de prevención de fraude).
 */
export function translateOpenpayError(errorCode?: number, _fallbackDesc?: string): string {
  switch (errorCode) {
    case 1001:
    case 1003:
      return 'No se pudo procesar el pago. Verifica los datos ingresados e intenta nuevamente.';
    case 2004:
    case 2005:
    case 2006:
    case 2007:
    case 2008:
    case 2009:
      return 'Verifica los datos de tu tarjeta e intenta nuevamente.';
    case 2010:
      return 'La tarjeta fue rechazada. No se pudo completar la validación de seguridad, intenta con otra tarjeta.';
    case 3001:
    case 3002:
    case 3003:
    case 3004:
    case 3005:
    case 3006:
    case 3009:
    case 3010:
    case 3011:
    case 3012:
      return 'La tarjeta fue rechazada. Por favor intenta con otra tarjeta o comunícate con tu banco.';
    default:
      return 'La tarjeta fue rechazada. Por favor intenta con otra tarjeta o comunícate con tu banco.';
  }
}
