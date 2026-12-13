
/**
 * @fileOverview Service functions for managing products and categories using Firestore.
 */

import { db, fetchFirestoreCollectionRest, invalidateFirestoreRestCache } from '@/lib/firebase';
import type { Product, Category, CategoryLevel } from '@/lib/types';
import {
  collection,
  getDocs,
  doc,
  getDoc,
  query,
  where,
  orderBy,
  setDoc, 
  updateDoc,
  deleteDoc,
  Timestamp,
  writeBatch,
  limit,
  QueryConstraint, 
  serverTimestamp,
  addDoc,
} from 'firebase/firestore';
import { getExchangeRate, getVatRate } from './settingsService';
import { getProductosSyscomMerida, getProductoSyscomById, getCategoriasSyscom, getSucursalesSyscom, getRelacionadosSyscom } from './syscom';
const PRODUCTS_COLLECTION = 'products';
const CATEGORIES_COLLECTION = 'categories';


// Helper para convertir datos crudos (REST o Snapshot) de Firestore a Product
function rawDataToProduct(
  id: string,
  data: Record<string, any>,
  exchangeRate: number,
  vatRate: number
): Product {
  let imageUrls = data.imageUrls || [];
  if (!Array.isArray(imageUrls) || imageUrls.length === 0) {
    imageUrls = ["https://placehold.co/600x400.png"];
  } else if (imageUrls.some((url: any) => typeof url !== 'string')) {
    imageUrls = ["https://placehold.co/600x400.png"];
  }

  let finalPrice = 0;
  const costPrice = Number(data.costPrice) || 0;
  const rawMargin = Number(data.profitMargin) || 0;
  // ProductForm guarda margen en porcentaje (ej. 20 = 20%); soportamos también decimal (0.20)
  const marginFactor = rawMargin > 1 ? rawMargin / 100 : rawMargin;
  const currency = data.currency || 'MXN';

  if (costPrice > 0) {
    const costInMxn = currency === 'USD' ? costPrice * exchangeRate : costPrice;
    const priceBeforeTax = costInMxn * (1 + marginFactor);
    const rawFinalPrice = priceBeforeTax * (1 + vatRate);
    // Protección en artículos < $100 MXN para absorber la tarifa fija de Openpay ($2.50 + IVA)
    finalPrice = rawFinalPrice > 0 && rawFinalPrice < 100 ? rawFinalPrice + 3 : rawFinalPrice;
  } else {
    finalPrice = typeof data.price === 'number' ? data.price : 0;
  }

  return {
    id, // The document ID is the SKU
    name: data.name || '',
    description: data.description || '',
    price: parseFloat(finalPrice.toFixed(2)),
    currency,
    costPrice,
    profitMargin: rawMargin,
    imageUrls,
    category: data.category || '',
    categoryId: data.categoryId || data.category || undefined,
    stock: typeof data.stock === 'number' ? data.stock : 0,
    brand: data.brand || '',
    line: data.line || id,
    series: data.series || '',
    isFeatured: !!data.isFeatured,
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : (data.createdAt || new Date(0).toISOString()),
    updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate().toISOString() : (data.updatedAt || new Date(0).toISOString()),
  };
}

// Helper to convert Firestore doc data to Product type, handling Timestamps
async function docToProduct(docSnapshot: any): Promise<Product> {
  const data = docSnapshot.data();
  const [exchangeRate, vatRate] = await Promise.all([getExchangeRate(), getVatRate()]);
  return rawDataToProduct(docSnapshot.id, data, exchangeRate, vatRate);
}

/**
 * Obtiene todos los productos agregados manualmente en Firestore (`products`),
 * con caché ligera de 30 segundos para reflejar altas/ediciones casi al instante.
 */
export async function getManualProducts(): Promise<Product[]> {
  try {
    const [docsMap, exchangeRate, vatRate] = await Promise.all([
      fetchFirestoreCollectionRest(PRODUCTS_COLLECTION, 600000),
      getExchangeRate(),
      getVatRate(),
    ]);
    const entries = Object.entries(docsMap || {});
    if (entries.length === 0) return [];
    return entries.map(([id, data]) => rawDataToProduct(id, data, exchangeRate, vatRate));
  } catch (error) {
    console.warn("Error fetching manual Firestore products:", error);
    return [];
  }
}

function filterManualProducts(
  manualProducts: Product[],
  categoryFilter?: string,
  searchTerm?: string,
  marca?: string,
  enExistencia?: boolean
): Product[] {
  return manualProducts.filter((p) => {
    if (enExistencia && (p.stock ?? 0) <= 0) return false;

    if (categoryFilter) {
      const catFilterLower = categoryFilter.trim().toLowerCase();
      const pCat = (p.category || '').trim().toLowerCase();
      const pCatId = (p.categoryId || '').trim().toLowerCase();
      if (pCat !== catFilterLower && pCatId !== catFilterLower) {
        return false;
      }
    }

    if (marca) {
      const brandLower = marca.trim().toLowerCase();
      if (!(p.brand || '').toLowerCase().includes(brandLower)) {
        return false;
      }
    }

    if (searchTerm) {
      const terms = searchTerm
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 0);
      const haystack = `${p.id} ${p.name} ${p.brand || ''} ${p.line || ''} ${p.series || ''} ${p.description || ''}`.toLowerCase();
      // Coincide si al menos todas las palabras están presentes o si coincide exactamente el SKU/modelo
      const allMatch = terms.every((t) => haystack.includes(t));
      if (!allMatch) return false;
    }

    return true;
  });
}

// Helper to convert Firestore doc data to Category type
function docToCategory(docSnapshot: any): Category {
  const data = docSnapshot.data();
  return {
    id: docSnapshot.id,
    name: data.name || '',
    description: data.description || '',
    isFeatured: !!data.isFeatured,
    featuredImageUrl: data.featuredImageUrl || '',
    parentId: data.parentId || null,
    level: data.level || 1, // Default to 1 if not set
    isVisible: data.isVisible !== false, // Default to true
    alias: data.alias || '',
    showInNavbar: data.showInNavbar !== undefined ? data.showInNavbar : true,
  };
}

/**
 * Pone primero los productos con existencia (stock > 0) y despues los agotados / bajo pedido.
 * Es un orden estable: dentro de cada grupo se respeta el orden original de Syscom.
 */
export function inStockFirst<T extends { stock?: number }>(products: T[]): T[] {
  const withStock: T[] = [];
  const withoutStock: T[] = [];
  for (const p of products) {
    if ((p.stock ?? 0) > 0) withStock.push(p);
    else withoutStock.push(p);
  }
  return [...withStock, ...withoutStock];
}

export async function getProducts(
  categoryFilter?: string,
  searchTerm?: string,
  resultLimit?: number,
  marca?: string,
  orden?: string,
  sucursal?: string,
  nuevo?: boolean,
  cajaAbierta?: boolean,
  enExistencia?: boolean,
  oferta?: boolean,
  outlet?: boolean
): Promise<Product[]> {
  try {
    // Consultar productos manuales (Firestore) y catálogo Syscom en paralelo
    const [manualAll, syscomProducts] = await Promise.all([
      getManualProducts(),
      getProductosSyscomMerida(
        categoryFilter,
        searchTerm,
        marca,
        orden,
        sucursal,
        nuevo,
        cajaAbierta,
        enExistencia,
        oferta,
        outlet
      ).catch((err) => {
        console.error("Error fetching Syscom products:", err);
        return [] as Product[];
      }),
    ]);

    const filteredManual = filterManualProducts(
      manualAll,
      categoryFilter,
      searchTerm,
      marca,
      enExistencia
    );

    // Unificar: productos manuales primero, sin duplicar SKUs con Syscom
    const manualIds = new Set(filteredManual.map((p) => p.id));
    let products: Product[] = [
      ...filteredManual,
      ...syscomProducts.filter((p) => !manualIds.has(p.id)),
    ];

    // Aplicar orden explícito por precio si el usuario lo pidió
    if (orden === 'precio:asc') {
      products = [...products].sort((a, b) => (a.price || 0) - (b.price || 0));
    } else if (orden === 'precio:desc') {
      products = [...products].sort((a, b) => (b.price || 0) - (a.price || 0));
    } else if (!orden) {
      // Con existencia primero. Si el usuario eligió un orden explícito se respeta tal cual.
      products = inStockFirst(products);
    }

    if (resultLimit && products.length > resultLimit) {
      return products.slice(0, resultLimit);
    }

    return products;
  } catch (error) {
    console.error("Error fetching merged products:", error);
    return [];
  }
}

export async function getProductById(id: string): Promise<Product | null> {
  try {
    // 1. Buscar primero en productos manuales de Firestore
    const manualProducts = await getManualProducts();
    const manualMatch = manualProducts.find((p) => p.id === id);
    if (manualMatch) {
      return manualMatch;
    }

    // 2. Fallback directo por SDK de Firestore (por si acaba de crearse hace < 30s)
    try {
      const snap = await getDoc(doc(db, PRODUCTS_COLLECTION, id));
      if (snap.exists()) {
        return await docToProduct(snap);
      }
    } catch {
      // ignore client/server SDK differences
    }

    // 3. Buscar en Syscom
    return await getProductoSyscomById(id);
  } catch (error) {
    console.error("Error fetching product by SKU (ID):", id, error);
    return null;
  }
}

export async function getProductsByIds(ids: string[]): Promise<Product[]> {
    if (!ids || ids.length === 0) {
        return [];
    }
    
    try {
        const fetchPromises = ids.map(id => getProductById(id));
        const results = await Promise.all(fetchPromises);
        return results.filter((p): p is Product => p !== null);
    } catch (error) {
        console.error("Error fetching products by IDs:", error);
        return [];
    }
}

/**
 * Obtiene accesorios y productos verdaderamente relacionados al producto actual:
 * 1. Consulta el endpoint oficial de Syscom (/productos/{id}/relacionados)
 * 2. Si se requieren más complementos, consulta la subcategoría específica más profunda
 * 3. Si aún faltan, realiza una búsqueda inteligente por marca y palabras clave del producto
 */
export async function getRelatedProductsForProduct(product: Product): Promise<Product[]> {
  try {
    let results: Product[] = [];

    // 1. Accesorios e ingeniería oficial de Syscom
    try {
      const directRelacionados = await getRelacionadosSyscom(product.id);
      if (Array.isArray(directRelacionados)) {
        results = directRelacionados.filter(p => p && p.id && p.id !== product.id);
      }
    } catch (e) {
      console.warn("Error buscando relacionados directos Syscom:", e);
    }

    // 2. Si no hay suficientes, buscar en la subcategoría específica más profunda
    if (results.length < 8) {
      try {
        const catId = product.categorias_adicionales && product.categorias_adicionales.length > 0
          ? String(product.categorias_adicionales[product.categorias_adicionales.length - 1].id)
          : (product.categoryId ? String(product.categoryId) : undefined);

        if (catId) {
          const categoryProducts = await getProductosSyscomMerida(catId, undefined, undefined, undefined, undefined, undefined, undefined, true);
          if (Array.isArray(categoryProducts)) {
            const filtered = categoryProducts.filter(p => p && p.id && p.id !== product.id && !results.some(r => r.id === p.id));
            results = [...results, ...filtered];
          }
        }
      } catch (e) {
        console.warn("Error buscando productos por subcategoría:", e);
      }
    }

    // 3. Si aún faltan, buscar por palabras clave principales del nombre del producto
    if (results.length < 4 && product.name) {
      try {
        const keywords = product.name
          .replace(/[^\w\s]/gi, ' ')
          .split(/\s+/)
          .filter(w => w.length > 3 && !['para', 'con', 'las', 'los', 'del', 'por'].includes(w.toLowerCase()))
          .slice(0, 2)
          .join(' ');

        if (keywords) {
          const keywordProducts = await getProductosSyscomMerida(undefined, keywords, undefined, undefined, undefined, undefined, undefined, true);
          if (Array.isArray(keywordProducts)) {
            const filtered = keywordProducts.filter(p => p && p.id && p.id !== product.id && !results.some(r => r.id === p.id));
            results = [...results, ...filtered];
          }
        }
      } catch (e) {
        console.warn("Error buscando productos por palabras clave:", e);
      }
    }

    // 4. Fallback por Marca
    if (results.length < 4 && product.brand) {
      try {
        const brandProducts = await getProductosSyscomMerida(undefined, undefined, product.brand, undefined, undefined, undefined, undefined, true);
        if (Array.isArray(brandProducts)) {
          const filtered = brandProducts.filter(p => p && p.id && p.id !== product.id && !results.some(r => r.id === p.id));
          results = [...results, ...filtered];
        }
      } catch (e) {
        console.warn("Error buscando productos por marca:", e);
      }
    }

    return results.slice(0, 8);
  } catch (error) {
    console.error("Error global fetching intelligent related products:", error);
    return [];
  }
}


// Respaldo de las configuraciones guardadas en Firestore (categories) para cuando se agota la cuota diaria (HTTP 429)
const DEFAULT_CATEGORY_OVERRIDES: Record<string, Partial<Category>> = {
  '22': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/HANWHATECHWINWISENET/ANOL7022R/ANOL7022R-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '25': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/KENWOOD/NX1200NK/NX1200NK-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '26': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/RUIJIE/RGES209GCP/RGES209GCP-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '27': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/EPCOM/XMRDASHCAMADPLUS/XMRDASHCAMADPLUS-p.PNG',
    isFeatured: false,
    isVisible: false,
    showInNavbar: true,
  },
  '30': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/CYBERPOWER/OLS3000RT2UA/OLS3000RT2UA-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '32': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/AKUBELA/RT61D1US/RT61D1US-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '37': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/SAFRANMORPHO/293678628/293678628-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '38': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/NOTIFIER/NFS320/NFS320-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '42': {
    featuredImageUrl: 'https://ftp3.syscom.mx/usuarios/fotos/BancoFotografiasSyscom/AI/UPSCALE/171334/portada_0S400.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '65811': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/SIEMON/9T7L4E10/9T7L4E10-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '66523': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=avif,fit=pad,width=220,height=220,dpr=2,quality=95,background=transparent/usuarios/fotos/BancoFotografiasSyscom/BOSEPROFESSIONAL/S1PROPLUS/S1PROPLUS-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '66630': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=avif,fit=pad,width=220,height=220,dpr=2,quality=95,background=transparent/usuarios/fotos/BancoFotografiasSyscom/DOBOT/CR5A/CR5A-p.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '67040': {
    featuredImageUrl: 'https://ftp3.syscom.mx/usuarios/fotos/BancoFotografiasSyscom/SUNMI/D3PRO/portada_0S400.PNG',
    isFeatured: true,
    isVisible: true,
    showInNavbar: true,
  },
  '422': {
    featuredImageUrl: 'https://ftp3.syscom.mx/cdn-cgi/image/format=webp,width=300,height=300/usuarios/fotos/BancoFotografiasSyscom/HANWHATECHWINWISENET/ANOL7022R/ANOL7022R-p.PNG',
    isFeatured: false,
    isVisible: true,
    showInNavbar: true,
  },
};

export async function getCategories(includeSubcategories = true): Promise<Category[]> {
  try {
     const syscomCategories = await getCategoriasSyscom(includeSubcategories);
     
     // Obtener overrides locales de Firebase (imágenes, isFeatured, isVisible, alias)
     let localOverrides: Record<string, Partial<Category>> = {};
     try {
       if (typeof window === 'undefined') {
         localOverrides = await fetchFirestoreCollectionRest(CATEGORIES_COLLECTION);
       } else {
         const categoriesRef = collection(db, CATEGORIES_COLLECTION);
         const snapshot = await getDocs(categoriesRef);
         snapshot.forEach(docSnap => {
           localOverrides[docSnap.id] = docSnap.data() as Partial<Category>;
         });
       }
     } catch (e) {
       console.warn("Could not load category overrides from Firestore, using Syscom defaults:", e);
     }
 
     // Mezclar Syscom con configuraciones locales (con respaldo de DEFAULT_CATEGORY_OVERRIDES si Firestore da 429)
     return syscomCategories.map(cat => {
       const baseOverride = DEFAULT_CATEGORY_OVERRIDES[cat.id];
       const liveOverride = localOverrides[cat.id];
       const override = (baseOverride || liveOverride) ? { ...baseOverride, ...liveOverride } : undefined;
       if (override) {
         const validOverrideImg =
           override.featuredImageUrl &&
           !override.featuredImageUrl.includes('images.unsplash.com') &&
           !override.featuredImageUrl.includes('placehold.co')
             ? override.featuredImageUrl
             : undefined;
         return {
           ...cat,
           featuredImageUrl: validOverrideImg || baseOverride?.featuredImageUrl || cat.featuredImageUrl,
           isFeatured: override.isFeatured !== undefined ? override.isFeatured : cat.isFeatured,
           description: override.description || cat.description,
           isVisible: override.isVisible !== undefined ? override.isVisible : true,
           alias: override.alias || '',
           showInNavbar: override.showInNavbar !== undefined ? override.showInNavbar : true,
         };
       }
       return {
         ...cat,
         isVisible: true,
         alias: '',
         showInNavbar: true,
       };
     });
     
  } catch (error) {
     console.error("Error fetching Syscom categories:", error);
     return [];
  }
}

export async function getSucursales(): Promise<{id: string, nombre: string}[]> {
  try {
     return await getSucursalesSyscom();
  } catch (error) {
     console.error("Error fetching Syscom branches:", error);
     return [];
  }
}

export async function getFeaturedCategories(): Promise<Category[]> {
  try {
     const cats = await getCategoriasSyscom();
     return cats.slice(0, 5); // Destacamos las primeras 5 de Syscom
  } catch (error) {
     return [];
  }
}

export async function addProduct(productData: Omit<Product, 'createdAt' | 'updatedAt' | 'priceInCurrency'>): Promise<Product> {
  if (!productData.id || productData.id.trim() === '') {
    throw new Error("SKU (id) is required to add a product.");
  }
  const sku = productData.id.trim();
  const productDocRef = doc(db, PRODUCTS_COLLECTION, sku);

  try {
    const docSnap = await getDoc(productDocRef);
    if (docSnap.exists()) {
      throw new Error(`Product with SKU ${sku} already exists.`);
    }

    const { id, ...dataToSet } = productData; // Exclude 'id' from data written to Firestore fields
    const newProductDataForFirestore = {
      ...dataToSet,
      name: productData.name,
      description: productData.description,
      // price is calculated on read, so we don't store it
      currency: productData.currency,
      costPrice: Number(productData.costPrice) || 0,
      profitMargin: Number(productData.profitMargin) || 0,
      imageUrls: Array.isArray(productData.imageUrls) && productData.imageUrls.length > 0 ? productData.imageUrls : ["https://placehold.co/600x400.png"],
      category: productData.category,
      stock: productData.stock,
      brand: productData.brand,
      line: productData.line,
      series: productData.series,
      isFeatured: !!productData.isFeatured,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    
    // Remove price from the object to be saved.
    delete (newProductDataForFirestore as any).price;

    await setDoc(productDocRef, newProductDataForFirestore);
    invalidateFirestoreRestCache(PRODUCTS_COLLECTION);
    
    const newDoc = await getDoc(productDocRef);
    return await docToProduct(newDoc);

  } catch (error) {
    console.error("Error adding product with SKU:", sku, error);
    throw error;
  }
}

export async function updateProduct(
  currentSku: string, 
  productDataWithNewSku: Omit<Product, 'createdAt' | 'updatedAt' | 'priceInCurrency'> & { isFeatured: boolean }
): Promise<Product | null> {
  const newSku = productDataWithNewSku.id.trim();
  const { id, ...dataToUpdate } = productDataWithNewSku;

  const productDataForFirestore = {
    ...dataToUpdate,
    name: dataToUpdate.name,
    description: dataToUpdate.description,
    currency: dataToUpdate.currency,
    costPrice: Number(dataToUpdate.costPrice) || 0,
    profitMargin: Number(dataToUpdate.profitMargin) || 0,
    imageUrls: Array.isArray(dataToUpdate.imageUrls) && dataToUpdate.imageUrls.length > 0 ? dataToUpdate.imageUrls : ["https://placehold.co/600x400.png"],
    category: dataToUpdate.category,
    stock: dataToUpdate.stock,
    brand: dataToUpdate.brand,
    line: dataToUpdate.line,
    series: dataToUpdate.series,
    isFeatured: !!dataToUpdate.isFeatured, // Ensure isFeatured is always a boolean
    updatedAt: serverTimestamp(),
  };

  delete (productDataForFirestore as any).price;

  if (currentSku === newSku) {
    // SKU hasn't changed, just update the document
    try {
      const productDocRef = doc(db, PRODUCTS_COLLECTION, currentSku);
      await updateDoc(productDocRef, productDataForFirestore);
      invalidateFirestoreRestCache(PRODUCTS_COLLECTION);
      const updatedDocSnap = await getDoc(productDocRef);
      return updatedDocSnap.exists() ? await docToProduct(updatedDocSnap) : null;
    } catch (error) {
      console.error("Error updating product with SKU:", currentSku, error);
      throw error;
    }
  } else {
    // SKU has changed: create new, delete old, in a batch
    const batch = writeBatch(db);
    const oldProductDocRef = doc(db, PRODUCTS_COLLECTION, currentSku);
    const newProductDocRef = doc(db, PRODUCTS_COLLECTION, newSku);

    try {
      // Check if new SKU already exists
      const newSkuDocSnap = await getDoc(newProductDocRef);
      if (newSkuDocSnap.exists()) {
        throw new Error(`The new SKU "${newSku}" already exists. SKUs must be unique.`);
      }

      // Fetch existing data from old SKU doc to merge createdAt if it exists
      const oldDocSnap = await getDoc(oldProductDocRef);
      let finalDataForNewDoc;
      if (oldDocSnap.exists()) {
        const oldData = oldDocSnap.data();
        finalDataForNewDoc = {
          ...productDataForFirestore,
          createdAt: oldData.createdAt || serverTimestamp(), // Preserve original createdAt
        };
      } else {
        // Should not happen if we are editing, but as a fallback
        finalDataForNewDoc = {
          ...productDataForFirestore,
          createdAt: serverTimestamp(),
        };
      }
      
      batch.set(newProductDocRef, finalDataForNewDoc);
      batch.delete(oldProductDocRef);
      
      await batch.commit();
      
      const newDocSnapAfterCommit = await getDoc(newProductDocRef);
      return newDocSnapAfterCommit.exists() ? await docToProduct(newDocSnapAfterCommit) : null;

    } catch (error) {
      console.error(`Error changing SKU from "${currentSku}" to "${newSku}":`, error);
      throw error;
    }
  }
}


export async function deleteProduct(id: string): Promise<void> { 
  try {
    const productDocRef = doc(db, PRODUCTS_COLLECTION, id);
    await deleteDoc(productDocRef);
    invalidateFirestoreRestCache(PRODUCTS_COLLECTION);
  } catch (error) {
    console.error("Error deleting product with SKU (ID):", id, error);
    throw error;
  }
}

export async function deleteProducts(ids: string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  // Firestore batch writes have a limit of 500 operations.
  // We chunk the array to handle more than 500 deletions if needed.
  try {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 500) {
      chunks.push(ids.slice(i, i + 500));
    }
    for (const chunk of chunks) {
      const batch = writeBatch(db);
      chunk.forEach(id => {
        const productDocRef = doc(db, PRODUCTS_COLLECTION, id);
        batch.delete(productDocRef);
      });
      await batch.commit();
    }
  } catch (error) {
    console.error("Error performing bulk delete on products:", error);
    throw error;
  }
}


export async function updateProductStock(productId: string, quantityToDecrement: number): Promise<void> {
  const productRef = doc(db, PRODUCTS_COLLECTION, productId);
  try {
    const productSnap = await getDoc(productRef);
    if (!productSnap.exists()) {
      // Instead of throwing an error, log a warning and return gracefully.
      // This handles cases where a product was deleted but still exists in a user's cart.
      console.warn(`Product with SKU ${productId} not found for stock update. Skipping.`);
      return;
    }
    const data = productSnap.data();
    const currentStock = data.stock || 0;
    const newStock = Math.max(0, currentStock - quantityToDecrement);
    
    if (newStock < 0) {
        console.warn(`Stock for product ${productId} would be negative. Setting to 0.`);
    }

    await updateDoc(productRef, {
      stock: newStock,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    // We still want to log and re-throw other potential errors (like permission issues).
    console.error(`Error updating stock for product SKU ${productId}:`, error);
    throw error;
  }
}

// Category Service Functions
export async function addCategory(categoryData: Omit<Category, 'id'>): Promise<Category> {
  try {
    const categoriesRef = collection(db, CATEGORIES_COLLECTION);
    const newCategoryData = {
        name: categoryData.name,
        description: categoryData.description || '',
        isFeatured: categoryData.isFeatured || false,
        featuredImageUrl: categoryData.featuredImageUrl || '',
        parentId: categoryData.parentId || null,
        level: categoryData.level,
        isVisible: categoryData.isVisible !== undefined ? categoryData.isVisible : true,
        alias: categoryData.alias || '',
    };
    const docRef = await addDoc(categoriesRef, newCategoryData);
    return { id: docRef.id, ...categoryData };
  } catch (error) {
    console.error("Error adding category:", error);
    throw error;
  }
}

export async function updateCategory(id: string, categoryData: Partial<Omit<Category, 'id'>>): Promise<Category> {
  try {
    const categoryDocRef = doc(db, CATEGORIES_COLLECTION, id);
    const updateData: { [key: string]: any } = { ...categoryData };
    
    if ('parentId' in categoryData) {
        updateData.parentId = categoryData.parentId || null;
    }
    
    if (updateData.isFeatured === undefined && categoryData.isFeatured !== undefined) { 
      updateData.isFeatured = categoryData.isFeatured;
    } else if (updateData.isFeatured === undefined) {
      delete updateData.isFeatured;
    }

    if (updateData.featuredImageUrl === undefined && categoryData.featuredImageUrl !== undefined) {
       updateData.featuredImageUrl = categoryData.featuredImageUrl;
    } else if (updateData.featuredImageUrl === undefined) {
       delete updateData.featuredImageUrl;
    }

    if (categoryData.isVisible !== undefined) {
      updateData.isVisible = categoryData.isVisible;
    }

    if (categoryData.showInNavbar !== undefined) {
      updateData.showInNavbar = categoryData.showInNavbar;
    }

    if (categoryData.alias !== undefined) {
      updateData.alias = categoryData.alias;
    }
    if (categoryData.alias !== undefined) {
      updateData.alias = categoryData.alias;
    }

    // Usamos setDoc con { merge: true } para crear el docto si no existía (ej. categorías que vienen directo de Syscom API)
    await setDoc(categoryDocRef, updateData, { merge: true });
    
    // Obtenemos el documento ya mezclado para retornar
    const updatedDocSnap = await getDoc(categoryDocRef);
     if (updatedDocSnap.exists()) {
      return docToCategory(updatedDocSnap);
    }
    
    // Si aún falla, retornamos un cast mínimo para no romper la UI
    return { id, ...categoryData } as Category;
  } catch (error) {
    console.error("Error updating category:", id, error);
    throw error;
  }
}

export async function deleteCategory(id: string): Promise<void> {
  try {
    const subcategoriesQuery = query(collection(db, CATEGORIES_COLLECTION), where('parentId', '==', id), limit(1));
    const subcategoriesSnapshot = await getDocs(subcategoriesQuery);
    if (!subcategoriesSnapshot.empty) {
      const categoryDoc = await getDoc(doc(db, CATEGORIES_COLLECTION, id));
      const categoryName = categoryDoc.exists() ? categoryDoc.data().name : id;
      throw new Error(`No se puede eliminar la categoría "${categoryName}" porque es padre de otras categorías. Reasigna o elimina las subcategorías primero.`);
    }

    const productsQuery = query(collection(db, PRODUCTS_COLLECTION), where('category', '==', id), limit(1));
    const productsSnapshot = await getDocs(productsQuery);
    if (!productsSnapshot.empty) {
      const categoryDoc = await getDoc(doc(db, CATEGORIES_COLLECTION, id));
      const categoryName = categoryDoc.exists() ? categoryDoc.data().name : id;
      throw new Error(`No se puede eliminar la categoría "${categoryName}" porque todavía está asociada con productos.`);
    }

    const categoryDocRef = doc(db, CATEGORIES_COLLECTION, id);
    await deleteDoc(categoryDocRef);
  } catch (error) {
    console.error("Error deleting category:", id, error);
    throw error;
  }
}

export async function getFeaturedProducts(): Promise<Product[]> {
  try {
    const [manualAll, syscomProducts] = await Promise.all([
      getManualProducts(),
      getProductosSyscomMerida().catch(() => [] as Product[]),
    ]);
    const manualFeatured = manualAll.filter((p) => p.isFeatured);
    const manualIds = new Set(manualFeatured.map((p) => p.id));
    const combined = [
      ...manualFeatured,
      ...syscomProducts.filter((p) => !manualIds.has(p.id)),
    ];
    return combined.slice(0, 8);
  } catch (error) {
    console.error("Error fetching featured products:", error);
    return [];
  }
}

export async function searchProductsAI(query: string, page = 1) {
  const { busquedaIASyscom } = await import('./syscom');
  return busquedaIASyscom(query, page);
}

