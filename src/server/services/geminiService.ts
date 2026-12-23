import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { PANTRY_CATEGORIES, PANTRY_UNITS } from '../../shared/constants.ts';
import { addDaysIso, getTodayIso } from './pantryHelpers.ts';
import { generateRuleBasedRecipes, type PantryCandidate } from './ruleBasedRecipes.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseJsonSafely(raw: string): unknown {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error('AI response did not contain valid JSON.');
  }
}

const stringFromAny = z
  .union([z.string(), z.number(), z.boolean(), z.null(), z.undefined()])
  .transform((v) => (v === null || v === undefined ? '' : String(v).trim()));

const optionalStringFromAny = (fallback: string | null) =>
  stringFromAny
    .optional()
    .transform((v) => {
      const s = v ?? '';
      return s.length > 0 ? s : fallback;
    });

const clampedInt = (fallback: number, min: number, max: number) =>
  z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .optional()
    .transform((v) => {
      const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(min, Math.round(n)));
    });

const nonNegativeNumber = (fallback = 0) =>
  z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .optional()
    .transform((v) => {
      const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(n) || n < 0) return fallback;
      return Math.round(n * 100) / 100;
    });

const booleanFromAny = z
  .union([z.boolean(), z.string(), z.number(), z.null(), z.undefined()])
  .optional()
  .transform((v) => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    const s = String(v ?? '').trim().toLowerCase();
    return s === 'true' || s === 'yes' || s === '1';
  });

const aiRecipeSchema = z.object({
  recipes: z
    .array(
      z.object({
        title: stringFromAny.pipe(z.string().min(1)),
        cuisine: optionalStringFromAny('Indian').transform((v) => v ?? 'Indian'),
        description: optionalStringFromAny('Home-style Indian dish tailored to your pantry.').transform(
          (v) => v ?? 'Home-style Indian dish tailored to your pantry.',
        ),
        prepTimeMinutes: clampedInt(25, 1, 360),
        servings: clampedInt(2, 1, 20),
        estimatedCostInr: nonNegativeNumber(80),
        dietaryType: optionalStringFromAny('Vegetarian').transform((v) => v ?? 'Vegetarian'),
        expiringIngredientsUsed: z
          .array(stringFromAny)
          .nullish()
          .transform((arr) => (arr ?? []).filter(Boolean)),
        expiringBenefitSummary: optionalStringFromAny(
          'Makes practical use of items currently in your pantry.',
        ).transform((v) => v ?? 'Makes practical use of items currently in your pantry.'),
        ingredients: z
          .array(
            z.object({
              name: stringFromAny.pipe(z.string().min(1)),
              quantity: optionalStringFromAny('1').transform((v) => v ?? '1'),
              unit: optionalStringFromAny('as needed').transform((v) => v ?? 'as needed'),
              isAvailable: booleanFromAny,
              substitute: optionalStringFromAny(null),
            }),
          )
          .default([]),
        instructions: z
          .array(stringFromAny)
          .transform((arr) => arr.filter((s) => s.length > 0))
          .pipe(z.array(z.string()).min(1)),
      }),
    )
    .min(1),
});

export interface GenerateRecipesInput {
  pantry: PantryCandidate[];
  selectedIngredientNames: string[];
  preferredCuisine: string;
  dietaryPreference: string;
  maxPrepMinutes: number;
  maxBudgetInr: number;
  onlyExpiring: boolean;
  customPrompt?: string;
}

export async function generateSmartRecipes(input: GenerateRecipesInput) {
  const expiringList = input.pantry.filter((i) => i.daysRemaining >= 0 && i.daysRemaining <= 7);
  const ai = getGeminiClient();

  if (!ai) {
    return {
      source: 'rule_based' as const,
      notice: 'Gemini API key is not configured in this environment, so recommendations came from the built-in Indian rule-based engine.',
      recipes: generateRuleBasedRecipes(
        input.pantry,
        input.preferredCuisine,
        input.dietaryPreference,
        input.selectedIngredientNames,
        input.maxPrepMinutes,
      ),
    };
  }

  const inventorySummary = input.pantry
    .map(
      (item) =>
        `- ${item.name} (${item.quantity} ${item.unit}, ${item.category}, expires in ${item.daysRemaining} days)`,
    )
    .join('\n');

  const expiringSummary =
    expiringList.length > 0
      ? expiringList.map((i) => `${i.name} (${i.daysRemaining}d left)`).join(', ')
      : 'None urgently expiring';

  const focusSummary =
    input.selectedIngredientNames.length > 0
      ? input.selectedIngredientNames.join(', ')
      : input.onlyExpiring
        ? expiringSummary
        : 'Best mix prioritizing expiring items';

  const prompt = `
Generate 3 practical, authentic, affordable Indian home recipes tailored for an Indian household.

User pantry:
${inventorySummary || 'Empty pantry (suggest everyday staples)'}

Expiring soon (prioritize these FIRST):
${expiringSummary}

Focus ingredients requested: ${focusSummary}
Preferred regional cuisine: ${input.preferredCuisine}
Dietary restriction: ${input.dietaryPreference}
Max cooking time: ${input.maxPrepMinutes} minutes
Max budget per meal (INR): ₹${input.maxBudgetInr}
Extra note from cook: ${input.customPrompt || 'Keep meals nutritious, comforting, and everyday.'}

Rules:
1. Prioritize ingredients expiring within 1-7 days.
2. Minimize extra ingredients needed outside the user pantry.
3. Mark isAvailable true ONLY if the ingredient matches an item in the pantry list.
4. Provide realistic Indian substitute ideas for missing items.
5. Estimate realistic cost in INR and servings.
6. Give crisp, practical step-by-step instructions.
`.trim();

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are an expert Indian home chef and food-waste reduction nutritionist. Return strictly valid JSON matching the requested schema.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            recipes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  cuisine: { type: 'string' },
                  description: { type: 'string' },
                  prepTimeMinutes: { type: 'integer' },
                  servings: { type: 'integer' },
                  estimatedCostInr: { type: 'number' },
                  dietaryType: { type: 'string' },
                  expiringIngredientsUsed: { type: 'array', items: { type: 'string' } },
                  expiringBenefitSummary: { type: 'string' },
                  ingredients: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        quantity: { type: 'string' },
                        unit: { type: 'string' },
                        isAvailable: { type: 'boolean' },
                        substitute: { type: 'string' },
                      },
                      required: ['name', 'quantity', 'unit', 'isAvailable'],
                    },
                  },
                  instructions: { type: 'array', items: { type: 'string' } },
                },
                required: [
                  'title',
                  'cuisine',
                  'description',
                  'prepTimeMinutes',
                  'servings',
                  'estimatedCostInr',
                  'dietaryType',
                  'expiringIngredientsUsed',
                  'expiringBenefitSummary',
                  'ingredients',
                  'instructions',
                ],
              },
            },
          },
          required: ['recipes'],
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Empty AI response.');
    }
    const parsed = aiRecipeSchema.parse(parseJsonSafely(raw));

    return {
      source: 'ai' as const,
      notice: null,
      recipes: parsed.recipes.map((r) => ({
        ...r,
        source: 'ai' as const,
        imageUrl: pickDishImage(r.title),
        ingredients: r.ingredients.map((ing) => ({
          name: ing.name,
          quantity: ing.quantity,
          unit: ing.unit,
          isAvailable: ing.isAvailable,
          substitute: ing.substitute ?? null,
          pantryItemId:
            input.pantry.find((p) => p.name.toLowerCase().includes(ing.name.toLowerCase()) || ing.name.toLowerCase().includes(p.name.toLowerCase()))?.id ?? null,
        })),
      })),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(
        'Gemini recipe generation failed validation, using fallback engine:',
        error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
    } else {
      console.error('Gemini recipe generation failed, using fallback engine:', error);
    }
    return {
      source: 'rule_based' as const,
      notice: 'AI service was temporarily unavailable, so recommendations were generated with the rule-based Indian recipe engine.',
      recipes: generateRuleBasedRecipes(
        input.pantry,
        input.preferredCuisine,
        input.dietaryPreference,
        input.selectedIngredientNames,
        input.maxPrepMinutes,
      ),
    };
  }
}

function pickDishImage(title: string): string | null {
  const lower = title.toLowerCase();
  if (lower.includes('palak') || lower.includes('spinach') || lower.includes('saag') || lower.includes('paneer')) {
    return '/src/assets/images/recipe_palak_paneer_1797673056779.jpg';
  }
  if (lower.includes('pulao') || lower.includes('biryani') || lower.includes('rice') || lower.includes('khichdi')) {
    return '/src/assets/images/recipe_veg_pulao_1797673057809.jpg';
  }
  if (lower.includes('dal') || lower.includes('pappu') || lower.includes('sambar') || lower.includes('rasam') || lower.includes('curry')) {
    return '/src/assets/images/recipe_dal_tadka_1797673058259.jpg';
  }
  return null;
}

const parsedGrocerySchema = z.object({
  items: z.array(
    z.object({
      name: z.string().min(1),
      category: z.enum(PANTRY_CATEGORIES),
      quantity: z.number().positive(),
      unit: z.enum(PANTRY_UNITS),
      purchasePriceInr: z.number().min(0),
      daysUntilExpiry: z.number().int().min(1).max(365),
      storageLocation: z.string().min(1),
    }),
  ).min(1),
});

export async function parseNaturalLanguageGroceries(text: string) {
  const ai = getGeminiClient();
  const today = getTodayIso();

  if (!ai) {
    // Simple deterministic parser fallback
    const parts = text
      .split(/,|and|\n/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const items = parts.slice(0, 8).map((segment) => {
      const qtyMatch = segment.match(/(\d+(?:\.\d+)?)\s*(kg|g|grams|l|litre|litres|ml|pcs|pieces|packets|packet|bunches|bunch)?/i);
      const priceMatch = segment.match(/(?:rs\.?|₹|inr|for)\s*(\d+(?:\.\d+)?)/i);
      const rawQty = qtyMatch ? Number(qtyMatch[1]) : 1;
      const unitToken = (qtyMatch?.[2] || 'pieces').toLowerCase();
      let unit: (typeof PANTRY_UNITS)[number] = 'pieces';
      if (unitToken.startsWith('kg')) unit = 'kg';
      else if (unitToken.startsWith('g')) unit = 'grams';
      else if (unitToken === 'ml') unit = 'ml';
      else if (unitToken.startsWith('l')) unit = 'litres';
      else if (unitToken.startsWith('pack')) unit = 'packets';
      else if (unitToken.startsWith('bunch')) unit = 'bunches';
      const cleanName = segment
        .replace(/(?:bought|purchased|added|got)/gi, '')
        .replace(/(?:rs\.?|₹|inr|for)\s*\d+(?:\.\d+)?(?:\s*rupees)?/gi, '')
        .replace(/\d+(?:\.\d+)?\s*(kg|g|grams|l|litre|litres|ml|pcs|pieces|packets|packet|bunches|bunch)?/gi, '')
        .trim();
      return {
        name: cleanName ? cleanName[0].toUpperCase() + cleanName.slice(1) : 'Grocery Item',
        category: 'Other' as const,
        quantity: rawQty || 1,
        unit,
        purchasePriceInr: priceMatch ? Number(priceMatch[1]) : 60,
        purchaseDate: today,
        expirationDate: addDaysIso(today, unit === 'litres' ? 4 : 7),
        storageLocation: unit === 'litres' ? 'Refrigerator' : 'Pantry Shelf',
      };
    });
    return { source: 'fallback' as const, items };
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'Extract Indian household grocery items from natural language text. Estimate sensible shelf-life days in an Indian kitchen if not stated.',
    input: `Parse these groceries into structured items: "${text}". Use only these categories: ${PANTRY_CATEGORIES.join(', ')}. Use only these units: ${PANTRY_UNITS.join(', ')}.`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                category: { type: 'string' },
                quantity: { type: 'number' },
                unit: { type: 'string' },
                purchasePriceInr: { type: 'number' },
                daysUntilExpiry: { type: 'integer' },
                storageLocation: { type: 'string' },
              },
              required: ['name', 'category', 'quantity', 'unit', 'purchasePriceInr', 'daysUntilExpiry', 'storageLocation'],
            },
          },
        },
        required: ['items'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Could not parse groceries from AI output.');
  const validated = parsedGrocerySchema.parse(parseJsonSafely(raw));
  return {
    source: 'ai' as const,
    items: validated.items.map((item) => ({
      name: item.name,
      category: item.category,
      quantity: item.quantity,
      unit: item.unit,
      purchasePriceInr: item.purchasePriceInr,
      purchaseDate: today,
      expirationDate: addDaysIso(today, item.daysUntilExpiry),
      storageLocation: item.storageLocation,
    })),
  };
}

const shoppingSuggestionSchema = z.object({
  suggestions: z.array(
    z.object({
      itemName: z.string(),
      category: z.string(),
      quantity: z.number().positive(),
      unit: z.string(),
      estimatedPriceInr: z.number().min(0),
      reason: z.string(),
    }),
  ).min(1),
});

export async function generateSmartShoppingSuggestions(
  pantryNames: string[],
  frequentlyConsumed: string[],
  preferredCuisine: string,
) {
  const ai = getGeminiClient();
  const pantryLower = new Set(pantryNames.map((n) => n.toLowerCase()));

  if (!ai) {
    const staples = [
      { itemName: 'Ginger', category: 'Vegetables', quantity: 200, unit: 'grams', estimatedPriceInr: 45, reason: 'Everyday tempering staple missing from pantry.' },
      { itemName: 'Green Chillies', category: 'Vegetables', quantity: 150, unit: 'grams', estimatedPriceInr: 25, reason: 'Needed for daily South/North Indian curries.' },
      { itemName: 'Moong Dal', category: 'Pulses and Lentils', quantity: 500, unit: 'grams', estimatedPriceInr: 75, reason: 'High-protein everyday lentil variety.' },
      { itemName: 'Lemon', category: 'Fruits', quantity: 6, unit: 'pieces', estimatedPriceInr: 30, reason: 'Adds brightness to dal, pulao, and salads.' },
      { itemName: 'Curry Leaves', category: 'Vegetables', quantity: 1, unit: 'bunches', estimatedPriceInr: 15, reason: `Essential for ${preferredCuisine} tadka.` },
    ];
    return {
      source: 'rule_based' as const,
      suggestions: staples.filter((s) => !Array.from(pantryLower).some((p) => p.includes(s.itemName.toLowerCase()))),
    };
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an Indian household grocery planner. Never recommend items already well-stocked in the pantry.',
    input: `
Current pantry items (DO NOT duplicate these): ${pantryNames.join(', ') || 'None'}
Recently consumed staples: ${frequentlyConsumed.join(', ') || 'Rice, Dal, Onions, Tomatoes, Milk'}
Preferred cuisine: ${preferredCuisine}

Suggest 5 practical Indian grocery items to buy this week with estimated INR prices and a short reason.
`.trim(),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          suggestions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                itemName: { type: 'string' },
                category: { type: 'string' },
                quantity: { type: 'number' },
                unit: { type: 'string' },
                estimatedPriceInr: { type: 'number' },
                reason: { type: 'string' },
              },
              required: ['itemName', 'category', 'quantity', 'unit', 'estimatedPriceInr', 'reason'],
            },
          },
        },
        required: ['suggestions'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Empty shopping suggestion output.');
  const validated = shoppingSuggestionSchema.parse(parseJsonSafely(raw));
  return {
    source: 'ai' as const,
    suggestions: validated.suggestions.filter(
      (s) => !Array.from(pantryLower).some((p) => p.includes(s.itemName.toLowerCase())),
    ),
  };
}

export async function answerPantryQuery(
  question: string,
  pantrySummary: string,
  preferredCuisine: string,
) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Gemini API key is not configured. Please verify your API key in Settings > Secrets.');
  }
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are Smart Pantry AI, a concise, practical Indian kitchen advisor. Focus on ingredient substitutions, storage tips for Indian climate, and using expiring items first. Keep answers under 140 words.',
    input: `Household cuisine: ${preferredCuisine}\nCurrent pantry:\n${pantrySummary}\n\nQuestion: ${question}`,
    store: false,
  });
  return interaction.output_text?.trim() || 'No response generated. Please try rephrasing your question.';
}

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export interface DetectedGroceryItem {
  name: string;
  category: (typeof PANTRY_CATEGORIES)[number];
  quantity: number;
  unit: (typeof PANTRY_UNITS)[number];
  purchasePriceInr: number;
  purchaseDate: string;
  expirationDate: string;
  storageLocation: string;
  notes?: string;
}

const visionGrocerySchema = z.object({
  storeName: z.string().optional().nullable(),
  items: z.array(
    z.object({
      name: z.string().min(1),
      category: z.enum(PANTRY_CATEGORIES),
      quantity: z.number().positive(),
      unit: z.enum(PANTRY_UNITS),
      purchasePriceInr: z.number().min(0),
      daysUntilExpiry: z.number().int().min(1).max(730),
      storageLocation: z.string().min(1),
      notes: z.string().optional().nullable(),
    }),
  ),
});

function formatVisionItems(validated: z.infer<typeof visionGrocerySchema>): DetectedGroceryItem[] {
  const today = getTodayIso();
  return validated.items.map((item) => ({
    name: item.name.trim(),
    category: item.category,
    quantity: Number(item.quantity.toFixed(2)),
    unit: item.unit,
    purchasePriceInr: Number(item.purchasePriceInr.toFixed(2)),
    purchaseDate: today,
    expirationDate: addDaysIso(today, Math.min(item.daysUntilExpiry, 730)),
    storageLocation: item.storageLocation.trim() || 'Refrigerator',
    notes: item.notes?.trim() || undefined,
  }));
}

function getGroceryVisionSchema() {
  return {
    type: 'object',
    properties: {
      storeName: { type: 'string' },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            category: { type: 'string', enum: [...PANTRY_CATEGORIES] },
            quantity: { type: 'number' },
            unit: { type: 'string', enum: [...PANTRY_UNITS] },
            purchasePriceInr: { type: 'number' },
            daysUntilExpiry: { type: 'integer' },
            storageLocation: { type: 'string' },
            notes: { type: 'string' },
          },
          required: ['name', 'category', 'quantity', 'unit', 'purchasePriceInr', 'daysUntilExpiry', 'storageLocation'],
        },
      },
    },
    required: ['items'],
  };
}

export async function scanGroceryReceipt(
  base64Data: string,
  mimeType: AllowedImageMimeType,
): Promise<{ storeName: string | null; items: DetectedGroceryItem[] }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Gemini API key is not configured. Please check Settings > Secrets to enable receipt scanning.');
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an OCR specialist for Indian grocery bills and supermarket receipts (such as DMart, BigBasket, Blinkit, Reliance Smart, Spencer\'s, and local kirana stores). Extract only edible grocery/food items (ignore carry bags, GST totals, discounts, subtotals, phone numbers, and store addresses). Normalize abbreviated product names into clean readable Indian grocery names, convert units to the allowed list, extract line-item INR prices, and estimate realistic shelf-life days in an Indian kitchen.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: `Extract every grocery food item from this receipt. Allowed categories: ${PANTRY_CATEGORIES.join(', ')}. Allowed units: ${PANTRY_UNITS.join(', ')}. Storage locations: Refrigerator, Freezer, Pantry Shelf, Spice Rack, Vegetable Basket, Countertop. If the image is not a readable receipt, return an empty items array.`,
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: getGroceryVisionSchema(),
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('No receipt details could be extracted. Try uploading a clearer, well-lit photo.');
  }

  const validated = visionGrocerySchema.parse(parseJsonSafely(raw));
  return {
    storeName: validated.storeName?.trim() || null,
    items: formatVisionItems(validated),
  };
}

export async function recognizeGroceriesFromImage(
  base64Data: string,
  mimeType: AllowedImageMimeType,
): Promise<{ items: DetectedGroceryItem[] }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Gemini API key is not configured. Please check Settings > Secrets to enable image recognition.');
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You identify visible food items and Indian household groceries from photos of countertops, grocery bags, refrigerators, or pantry shelves. Group duplicates into one item with an estimated count/weight. Provide realistic Indian INR purchase price estimates and typical shelf-life days in an Indian kitchen.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: `Identify all clearly visible grocery food items in this photo. Allowed categories: ${PANTRY_CATEGORIES.join(', ')}. Allowed units: ${PANTRY_UNITS.join(', ')}. Storage locations: Refrigerator, Freezer, Pantry Shelf, Spice Rack, Vegetable Basket, Countertop. Return an empty items array if no food items are visible.`,
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: getGroceryVisionSchema(),
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Could not recognize any groceries from this image.');
  }

  const validated = visionGrocerySchema.parse(parseJsonSafely(raw));
  return {
    items: formatVisionItems(validated),
  };
}

const barcodeVisionSchema = z.object({
  barcode: z.string().nullable().optional(),
  productName: z.string().nullable().optional(),
  category: z.enum(PANTRY_CATEGORIES).nullable().optional(),
  quantity: z.number().positive().nullable().optional(),
  unit: z.enum(PANTRY_UNITS).nullable().optional(),
  estimatedPriceInr: z.number().min(0).nullable().optional(),
  daysUntilExpiry: z.number().int().min(1).max(730).nullable().optional(),
  storageLocation: z.string().nullable().optional(),
});

export async function readBarcodeFromImage(
  base64Data: string,
  mimeType: AllowedImageMimeType,
) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Gemini API key is not configured. Enter the barcode digits manually or check Settings > Secrets.');
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'Read any visible EAN-8, EAN-13, UPC-A, or UPC-E barcode digits and packaged food label details from the image.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: `Read the barcode digits (digits only, no spaces) and product name/size if visible. Allowed categories: ${PANTRY_CATEGORIES.join(', ')}. Allowed units: ${PANTRY_UNITS.join(', ')}.`,
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          barcode: { type: 'string' },
          productName: { type: 'string' },
          category: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          estimatedPriceInr: { type: 'number' },
          daysUntilExpiry: { type: 'integer' },
          storageLocation: { type: 'string' },
        },
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    return { barcode: null, productName: null };
  }
  const parsed = barcodeVisionSchema.safeParse(parseJsonSafely(raw));
  if (!parsed.success) {
    return { barcode: null, productName: null };
  }
  const cleanDigits = parsed.data.barcode?.replace(/\D/g, '') || null;
  return {
    ...parsed.data,
    barcode: cleanDigits && cleanDigits.length >= 8 && cleanDigits.length <= 14 ? cleanDigits : null,
  };
}

