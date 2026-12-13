/**
 * @fileOverview Utilidades EXCLUSIVAS DE SERVIDOR para la API REST de Openpay (BBVA).
 * Nunca importar este archivo desde componentes "use client" para garantizar
 * que OPENPAY_PRIVATE_KEY jamás se incluya en el bundle del navegador.
 */

import { OPENPAY_IS_SANDBOX, OPENPAY_MERCHANT_ID } from './openpay';

export function getOpenpayPrivateKey(): string {
  return process.env['OPENPAY_PRIVATE_KEY'] || '';
}

export function getOpenpayBaseUrl(): string {
  const host = OPENPAY_IS_SANDBOX
    ? 'https://sandbox-api.openpay.mx'
    : 'https://api.openpay.mx';
  return `${host}/v1/${OPENPAY_MERCHANT_ID}`;
}

export function getOpenpayAuthHeader(): string {
  const privateKey = getOpenpayPrivateKey();
  if (!privateKey) {
    throw new Error('Falta configurar la variable de entorno OPENPAY_PRIVATE_KEY en el servidor.');
  }
  const credentials = Buffer.from(`${privateKey}:`).toString('base64');
  return `Basic ${credentials}`;
}
