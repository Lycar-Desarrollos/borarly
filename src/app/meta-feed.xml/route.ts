/**
 * @fileOverview Meta Commerce Manager (Facebook & Instagram) Product Feed (RSS 2.0 / Google Shopping XML)
 *
 * URL: https://borarly.com/meta-feed.xml
 *
 * Diferencias clave respecto a /feed.xml (Google Merchant Center):
 * 1. Solo incluye productos EN STOCK (availability = in stock) — evita gastar anuncios en agotados.
 * 2. Garantiza imágenes >= 1000x1000 px vía /api/image-proxy (Meta rechaza imágenes < 500x500).
 * 3. Agrega etiquetas personalizadas (g:custom_label_0..2) para crear Conjuntos de Productos
 *    en Commerce Manager sin mezclar campañas:
 *    - custom_label_0 (audiencia): "cliente_final" | "instaladores"
 *    - custom_label_1 (viabilidad ads con margen actual): "frio" | "remarketing" | "organico"
 *    - custom_label_2 (marca): marca normalizada en mayúsculas (UGREEN, EZVIZ, PRECISION, etc.)
 */

import {
  getProductosSyscomMerida,
  getProductoSyscomById,
  obtenerTipoCambioSyscom,
  getCategoriasSyscomL1,
  getGoogleCategoryByName,
} from '@/services/syscom';
import { getVatRate, getProfitMargin } from '@/services/settingsService';
import type { Product } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const FETCH_TIMEOUT_MS = 25000;

/**
 * Catálogo VIP de alto margen ($3,100–$20,000 MXN, utilidad libre $280–$2,500 por venta)
 * para campañas Advantage+ con Meta Pixel (custom_label_3 = "vip_ads").
 */
const VIP_ADS_IDS = new Set<string>([
  // Wi-Fi Mesh TP-Link Deco (2-Pack y 3-Pack)
  '207923', // DECOX55-3PACK
  '188817', // DECOX20-3PACK
  '237083', // DECO-BE25-2PACK Wi-Fi 7
  '207922', // DECOX55-2PACK
  '159281', // DECOM5-3PACK
  // Cerraduras Inteligentes Biométricas EZVIZ
  '246852', // CS-DL50FVS/PLUS Facial
  '250226', // CSDL06PRO Doble Huella
  '229488', // CS-DL05-R100
  '231396', // CS-DL04/PRO
  '229471', // CS-DL05-R200
  // Cámaras Solares 4G y Videoporteros EZVIZ
  '228071', // CSEB8/4G/KIT Solar
  '222694', // CS-HP7 Videoportero 7" Touch 2K
  '230442', // CS-BC1C/4K Batería 10,400 mAh
  '224847', // CS-EB8/4G 2K+
  // Estaciones de Energía EcoFlow y UGREEN NAS
  '240816', // ECOFLOW EFR3 300W
  '227605', // ECOFLOW EFR620 800W
  '240813', // ECOFLOW EFD3 1800W
  '246325', // ECOFLOW Panel Solar 400W
  '239397', // UGREEN NAS 2 Bahías Intel N100
]);

// Palabras clave para clasificar cliente final vs instaladores/B2B
const CONSUMER_RE =
  /wi-?fi|cerradura|chapa|videoportero|timbre|power\s?bank|cargador|ugreen|router|mesh|extensor|micro\s?sd|dashcam|solar|linterna|taladro|rotomartillo|broca|mult[ií]metro|hogar inteligente|contacto inteligente|foco inteligente|bocina|aud[ií]fono/i;

const B2B_RE =
  /empresarial|direccionable|convencional|industrial|torre|otdr|snmp|firewall|switch|gpon|ont\b|nvr|dvr|rack|gabinete|bobina|carrete|panel de alarma|licencia|p[oó]liza|certificaci|flotilla|rs485|rs232|telem[aá]tica/i;

function escapeXml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toMetaHighResUrl(rawUrl: string): string {
  if (!rawUrl || rawUrl.includes('placehold.co')) return '';
  const hiRes = rawUrl.trim().replace(/S400\.PNG(?=\?|$)/i, 'S1000.PNG');
  if (hiRes.includes('syscom.mx')) {
    return `https://borarly.com/api/image-proxy?url=${encodeURIComponent(hiRes)}`;
  }
  return hiRes;
}

function classifyAudience(product: Product): 'cliente_final' | 'instaladores' {
  const text = `${product.name} ${product.brand || ''} ${product.category || ''}`;
  if (B2B_RE.test(text)) return 'instaladores';
  if (CONSUMER_RE.test(text)) return 'cliente_final';
  return 'instaladores';
}

function classifyAdTier(price: number): 'frio' | 'remarketing' | 'organico' {
  // Con margen base 25% y envío incluido, >= $3,500 aguanta CPA de tráfico frío,
  // $1,500-$3,499 aguanta remarketing/WhatsApp, < $1,500 conviene solo orgánico o en pack.
  if (price >= 3500) return 'frio';
  if (price >= 1500) return 'remarketing';
  return 'organico';
}

function cleanTitleForMobile(name: string): string {
  const cleaned = name
    .replace(/\s*\/\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 150 ? cleaned.substring(0, 147).trim() + '...' : cleaned;
}

function productToMetaXmlItem(product: Product, googleCategoryId: string): string {
  // Solo productos en stock real
  if (!product.stock || product.stock <= 0) return '';
  if (!product.price || isNaN(product.price) || product.price <= 0) return '';

  const rawMainUrl = product.imageUrls?.[0] || '';
  const imageUrl = toMetaHighResUrl(rawMainUrl);
  if (!imageUrl) return '';

  const price = product.price.toFixed(2);
  const productUrl = `https://borarly.com/products/${product.id}`;
  const brand = (product.brand || 'Borarly').trim();
  const model = (product.line || product.id).trim();

  let description = (product.description || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-zA-Z#0-9]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (description.length < 120) {
    description = `${product.name}. Marca ${brand}, modelo ${model}. ${description} Envío a todo México con garantía de fábrica. Disponible en Borarly.`;
  }
  description = description.substring(0, 5000).trim();

  const additionalImages = (product.imageUrls || [])
    .slice(1, 10)
    .map((url) => toMetaHighResUrl(url))
    .filter((url) => Boolean(url) && url !== imageUrl)
    .map((url) => `      <g:additional_image_link>${escapeXml(url)}</g:additional_image_link>`)
    .join('\n');

  const audience = VIP_ADS_IDS.has(product.id) ? 'cliente_final' : classifyAudience(product);
  const adTier = classifyAdTier(product.price);
  const brandLabel = brand.toUpperCase().substring(0, 40);
  const vipLabel = VIP_ADS_IDS.has(product.id) ? 'vip_ads' : 'standard';

  return `
    <item>
      <g:id>${escapeXml(product.id)}</g:id>
      <g:title>${escapeXml(cleanTitleForMobile(product.name))}</g:title>
      <g:description>${escapeXml(description)}</g:description>
      <g:link>${escapeXml(productUrl)}</g:link>
      <g:image_link>${escapeXml(imageUrl)}</g:image_link>
      ${additionalImages}
      <g:price>${price} MXN</g:price>
      <g:availability>in stock</g:availability>
      <g:condition>new</g:condition>
      <g:brand>${escapeXml(brand)}</g:brand>
      <g:mpn>${escapeXml(model)}</g:mpn>
      <g:inventory>${product.stock}</g:inventory>
      <g:google_product_category>${escapeXml(googleCategoryId)}</g:google_product_category>
      <g:custom_label_0>${audience}</g:custom_label_0>
      <g:custom_label_1>${adTier}</g:custom_label_1>
      <g:custom_label_2>${escapeXml(brandLabel)}</g:custom_label_2>
      <g:custom_label_3>${vipLabel}</g:custom_label_3>
    </item>`;
}

async function fetchCategoryWithTimeout(
  categoriaId: string,
  timeoutMs: number,
  pagina?: number,
  exchangeRate?: number,
  vatRate?: number,
  margin?: number
): Promise<Product[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const products = await getProductosSyscomMerida(
      categoriaId,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      true, // solo en existencia
      undefined,
      undefined,
      pagina,
      exchangeRate,
      vatRate,
      margin,
      controller.signal
    );
    clearTimeout(timeoutId);
    return products;
  } catch (e) {
    clearTimeout(timeoutId);
    console.warn(`Meta Feed: timeout o error en categoría ${categoriaId}`, e);
    return [];
  }
}

export async function GET() {
  try {
    const categorias = await getCategoriasSyscomL1();
    if (categorias.length === 0) {
      return new Response(
        '<?xml version="1.0"?><rss version="2.0"><channel><title>Error</title></channel></rss>',
        { status: 500, headers: { 'Content-Type': 'application/xml' } }
      );
    }

    const [exchangeRate, vatRate, margin] = await Promise.all([
      obtenerTipoCambioSyscom(),
      getVatRate(),
      getProfitMargin(),
    ]);

    const BATCH_SIZE = 4;
    const paginas = [1, 2, 3];
    const allFetchRequests = categorias.flatMap((cat) =>
      paginas.map((p) => ({ categoriaId: cat.id, categoriaNombre: cat.nombre, pagina: p }))
    );

    const resultsPorPagina: { categoriaNombre: string; products: Product[] }[] = [];

    for (let i = 0; i < allFetchRequests.length; i += BATCH_SIZE) {
      const batch = allFetchRequests.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(({ categoriaId, categoriaNombre, pagina }) =>
          fetchCategoryWithTimeout(
            categoriaId,
            FETCH_TIMEOUT_MS,
            pagina,
            exchangeRate,
            vatRate,
            margin
          ).then((products) => ({ categoriaNombre, products }))
        )
      );
      resultsPorPagina.push(...batchResults);
    }

    const seenIds = new Set<string>();
    const allItems: string[] = [];

    for (const { categoriaNombre, products } of resultsPorPagina) {
      const googleCategoryId = getGoogleCategoryByName(categoriaNombre);
      for (const product of products) {
        if (seenIds.has(product.id)) continue;
        seenIds.add(product.id);
        const item = productToMetaXmlItem(product, googleCategoryId);
        if (item) allItems.push(item);
      }
    }

    // Garantizar que los 19 SKUs VIP de alto margen siempre estén presentes en el feed
    const missingVipIds = Array.from(VIP_ADS_IDS).filter((id) => !seenIds.has(id));
    if (missingVipIds.length > 0) {
      const vipProducts = await Promise.all(
        missingVipIds.map((id) => getProductoSyscomById(id).catch(() => null))
      );
      for (const vp of vipProducts) {
        if (!vp || seenIds.has(vp.id)) continue;
        seenIds.add(vp.id);
        const gCat = getGoogleCategoryByName(vp.category || 'Electrónica');
        const item = productToMetaXmlItem(vp, gCat);
        if (item) allItems.push(item);
      }
    }

    const feedDate = new Date().toUTCString();
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Borarly – Catálogo Meta (Facebook e Instagram)</title>
    <link>https://borarly.com</link>
    <description>Catálogo actualizado con stock real para Facebook e Instagram Shopping y anuncios Advantage+.</description>
    <language>es-mx</language>
    <lastBuildDate>${feedDate}</lastBuildDate>
    ${allItems.join('\n')}
  </channel>
</rss>`;

    return new Response(xml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        'X-Feed-Items': String(allItems.length),
        'X-Feed-Categories': String(categorias.length),
      },
    });
  } catch (error) {
    console.error('Error generando Meta feed XML:', error);
    return new Response(
      '<?xml version="1.0"?><rss version="2.0"><channel><title>Error</title></channel></rss>',
      { status: 500, headers: { 'Content-Type': 'application/xml' } }
    );
  }
}
