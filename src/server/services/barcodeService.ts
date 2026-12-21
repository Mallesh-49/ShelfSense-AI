import { PANTRY_CATEGORIES, PANTRY_UNITS } from '../../shared/constants.ts';
import { addDaysIso, getTodayIso } from './pantryHelpers.ts';

type PantryCategory = (typeof PANTRY_CATEGORIES)[number];
type PantryUnit = (typeof PANTRY_UNITS)[number];

export interface BarcodeLookupResult {
  found: boolean;
  barcode: string;
  source: 'open_food_facts' | 'not_found';
  item: {
    name: string;
    category: PantryCategory;
    quantity: number;
    unit: PantryUnit;
    purchasePriceInr: number;
    purchaseDate: string;
    expirationDate: string;
    storageLocation: string;
    notes?: string;
  } | null;
}

function mapCategory(categoriesText: string): {
  category: PantryCategory;
  storageLocation: string;
  defaultShelfDays: number;
} {
  const lower = categoriesText.toLowerCase();
  if (/(milk|curd|yogurt|dahi|paneer|cheese|butter|ghee|cream|dairy)/.test(lower)) {
    return { category: 'Dairy', storageLocation: 'Refrigerator', defaultShelfDays: 7 };
  }
  if (/(vegetable|spinach|tomato|onion|potato|produce)/.test(lower)) {
    return { category: 'Vegetables', storageLocation: 'Vegetable Basket', defaultShelfDays: 7 };
  }
  if (/(fruit|mango|banana|apple|orange|juice)/.test(lower)) {
    return lower.includes('juice')
      ? { category: 'Beverages', storageLocation: 'Refrigerator', defaultShelfDays: 14 }
      : { category: 'Fruits', storageLocation: 'Countertop', defaultShelfDays: 7 };
  }
  if (/(rice|flour|atta|wheat|grain|pasta|noodle|oats|cereal|poha|rava)/.test(lower)) {
    return { category: 'Grains and Rice', storageLocation: 'Pantry Shelf', defaultShelfDays: 180 };
  }
  if (/(dal|lentil|pulse|bean|chickpea|chana|rajma|legume)/.test(lower)) {
    return { category: 'Pulses and Lentils', storageLocation: 'Pantry Shelf', defaultShelfDays: 180 };
  }
  if (/(spice|masala|turmeric|chilli|pepper|curry|seasoning|herb)/.test(lower)) {
    return { category: 'Spices', storageLocation: 'Spice Rack', defaultShelfDays: 240 };
  }
  if (/(biscuit|cookie|chip|namkeen|snack|cracker|chocolate|sweet|candy|wafer)/.test(lower)) {
    return { category: 'Snacks', storageLocation: 'Pantry Shelf', defaultShelfDays: 90 };
  }
  if (/(meat|chicken|fish|seafood|egg|mutton|prawn)/.test(lower)) {
    return { category: 'Meat and Seafood', storageLocation: 'Freezer', defaultShelfDays: 5 };
  }
  if (/(tea|coffee|chai|beverage|drink|soda|water|cola)/.test(lower)) {
    return { category: 'Beverages', storageLocation: 'Pantry Shelf', defaultShelfDays: 180 };
  }
  return { category: 'Other', storageLocation: 'Pantry Shelf', defaultShelfDays: 60 };
}

function parseQuantity(raw: string | undefined): { quantity: number; unit: PantryUnit } {
  if (!raw) return { quantity: 1, unit: 'packets' };
  const match = raw.match(/(\d+(?:\.\d+)?)\s*(kg|g|grams|gram|ml|l|litre|litres|liter|pcs|pieces)?/i);
  if (!match) return { quantity: 1, unit: 'packets' };
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return { quantity: 1, unit: 'packets' };
  const unitToken = (match[2] || '').toLowerCase();
  if (unitToken === 'kg') return { quantity: num, unit: 'kg' };
  if (unitToken.startsWith('g')) return { quantity: num, unit: 'grams' };
  if (unitToken === 'ml') return { quantity: num, unit: 'ml' };
  if (unitToken.startsWith('l')) return { quantity: num, unit: 'litres' };
  if (unitToken.startsWith('pc') || unitToken.startsWith('piece')) return { quantity: num, unit: 'pieces' };
  return { quantity: 1, unit: 'packets' };
}

export async function lookupBarcodeProduct(rawCode: string): Promise<BarcodeLookupResult> {
  const code = rawCode.replace(/\D/g, '');
  if (code.length < 8 || code.length > 14) {
    throw new Error('Barcode must contain 8 to 14 digits.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,brands,categories,quantity,serving_size`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'SmartPantryAI/1.0 (Indian Household Pantry Tracker)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return { found: false, barcode: code, source: 'not_found', item: null };
    }

    const json = (await res.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        brands?: string;
        categories?: string;
        quantity?: string;
      };
    };

    if (json.status !== 1 || !json.product?.product_name?.trim()) {
      return { found: false, barcode: code, source: 'not_found', item: null };
    }

    const product = json.product;
    const brand = product.brands?.split(',')[0]?.trim();
    const rawName = product.product_name!.trim();
    const displayName =
      brand && !rawName.toLowerCase().includes(brand.toLowerCase())
        ? `${brand} ${rawName}`
        : rawName;
    const mapped = mapCategory(`${product.categories ?? ''} ${displayName}`);
    const qty = parseQuantity(product.quantity);
    const today = getTodayIso();

    return {
      found: true,
      barcode: code,
      source: 'open_food_facts',
      item: {
        name: displayName.slice(0, 120),
        category: mapped.category,
        quantity: qty.quantity,
        unit: qty.unit,
        purchasePriceInr: 0,
        purchaseDate: today,
        expirationDate: addDaysIso(today, mapped.defaultShelfDays),
        storageLocation: mapped.storageLocation,
        notes: `Barcode: ${code}`,
      },
    };
  } catch (error) {
    console.warn('Open Food Facts barcode lookup failed:', error);
    return { found: false, barcode: code, source: 'not_found', item: null };
  } finally {
    clearTimeout(timer);
  }
}
