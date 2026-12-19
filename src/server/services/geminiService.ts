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

const aiRecipeSchema = z.object({
  recipes: z.array(
    z.object({
      title: z.string().min(2),
      cuisine: z.string().min(2),
      description: z.string().min(5),
      prepTimeMinutes: z.number().int().min(5).max(180),
      servings: z.number().int().min(1).max(12),
      estimatedCostInr: z.number().min(0),
      dietaryType: z.string().min(2),
      expiringIngredientsUsed: z.array(z.string()),
      expiringBenefitSummary: z.string(),
      ingredients: z.array(
        z.object({
          name: z.string(),
          quantity: z.string(),
          unit: z.string(),
          isAvailable: z.boolean(),
          substitute: z.string().nullable().optional(),
        }),
      ),
      instructions: z.array(z.string().min(3)).min(2),
    }),
  ).min(1),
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
    const parsed = aiRecipeSchema.parse(JSON.parse(raw));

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
    console.error('Gemini recipe generation failed, using fallback engine:', error);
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
  const validated = parsedGrocerySchema.parse(JSON.parse(raw));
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
  const validated = shoppingSuggestionSchema.parse(JSON.parse(raw));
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
