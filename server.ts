import 'dotenv/config';
import express, { type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  consumptionRecords,
  pantryItems,
  recipeIngredients,
  recipes,
  shoppingListItems,
  shoppingLists,
  users,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/server/services/userService.ts';
import {
  addDaysIso,
  convertToKgEquivalent,
  getDaysRemaining,
  getExpirationStatus,
  getTodayIso,
  safeNumber,
} from './src/server/services/pantryHelpers.ts';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  syncExpirationNotificationForItem,
  syncExpirationNotifications,
} from './src/server/services/notificationService.ts';
import {
  EMAIL_URGENT_DAYS,
  checkAndSendUrgentEmailForItem,
  getSchedulerStatus,
  getUserExpiringDigestItems,
  runExpirationCheckForUser,
  startExpirationScheduler,
} from './src/server/services/alertScheduler.ts';
import { sendExpirationDigestEmail } from './src/server/services/emailService.ts';
import { evaluateAndGetAchievements } from './src/server/services/gamificationService.ts';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  answerPantryQuery,
  generateSmartRecipes,
  generateSmartShoppingSuggestions,
  parseNaturalLanguageGroceries,
  readBarcodeFromImage,
  recognizeGroceriesFromImage,
  scanGroceryReceipt,
} from './src/server/services/geminiService.ts';
import { lookupBarcodeProduct } from './src/server/services/barcodeService.ts';
import { generateRuleBasedRecipes } from './src/server/services/ruleBasedRecipes.ts';
import {
  DIETARY_PREFERENCES,
  INDIAN_CUISINES,
  PANTRY_CATEGORIES,
  PANTRY_UNITS,
} from './src/shared/constants.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env['PORT'] || 3000);

app.use('/api/ai/scan-receipt', express.json({ limit: '8mb' }));
app.use('/api/ai/recognize-image', express.json({ limit: '8mb' }));
app.use('/api/ai/read-barcode', express.json({ limit: '8mb' }));
app.use(express.json({ limit: '1mb' }));

// Helper to hydrate authenticated user row
async function resolveDbUser(req: AuthRequest) {
  const decoded = req.user!;
  return getOrCreateUser(
    decoded.uid,
    decoded.email ?? '',
    decoded.name ?? undefined,
  );
}

function serializePantryItem(row: typeof pantryItems.$inferSelect) {
  const daysRemaining = getDaysRemaining(row.expirationDate);
  const status = getExpirationStatus(daysRemaining);
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    quantity: safeNumber(row.quantity),
    unit: row.unit,
    purchasePriceInr: safeNumber(row.purchasePriceInr),
    purchaseDate: row.purchaseDate,
    expirationDate: row.expirationDate,
    storageLocation: row.storageLocation,
    notes: row.notes,
    daysRemaining,
    status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function sendError(res: Response, status: number, message: string) {
  res.status(status).json({ error: message });
}

function mapDbWriteError(error: unknown, fallbackMessage: string): { status: number; message: string } {
  const errObj = error as { code?: string; cause?: { code?: string } } | null;
  const code = errObj?.code ?? errObj?.cause?.code;
  if (code === '22P02' || code === '22003') {
    return { status: 400, message: 'One or more numeric or date values are invalid.' };
  }
  if (code === '23502') {
    return { status: 400, message: 'A required field is missing.' };
  }
  if (code === '23503') {
    return { status: 400, message: 'Referenced household record does not exist.' };
  }
  if (code === '23505') {
    return { status: 409, message: 'That record already exists.' };
  }
  return { status: 500, message: fallbackMessage };
}

// Validation schemas
const pantryItemInputSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required.').max(120),
  category: z.enum(PANTRY_CATEGORIES),
  quantity: z.coerce.number().finite().positive('Quantity must be greater than 0.').max(10000),
  unit: z.enum(PANTRY_UNITS),
  purchasePriceInr: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? 0 : val),
    z.coerce.number().finite().min(0, 'Price cannot be negative.').max(100000),
  ),
  purchaseDate: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? getTodayIso() : val),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Purchase date must be YYYY-MM-DD.').default(() => getTodayIso()),
  ),
  expirationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiration date must be YYYY-MM-DD.'),
  storageLocation: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? 'Refrigerator' : val),
    z.string().trim().min(1).max(80).default('Refrigerator'),
  ),
  notes: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
    z.string().max(300).optional().nullable(),
  ),
});

const consumptionInputSchema = z.object({
  pantryItemId: z.coerce.number().int().positive().optional().nullable(),
  itemName: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  recordType: z.enum(['consumed', 'wasted']),
  quantity: z.coerce.number().positive().max(10000),
  unit: z.string().trim().min(1).max(40),
  estimatedValueInr: z.coerce.number().min(0).max(100000).default(0),
  reason: z.string().max(120).optional().nullable(),
  recordDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => getTodayIso()),
  notes: z.string().max(300).optional().nullable(),
  deductFromPantry: z.boolean().optional().default(true),
});

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  preferredCuisine: z.enum(INDIAN_CUISINES).optional(),
  dietaryPreference: z.enum(DIETARY_PREFERENCES).optional(),
  householdSize: z.coerce.number().int().min(1).max(20).optional(),
  monthlyBudgetInr: z.coerce.number().min(500).max(500000).optional(),
  monthlyWasteGoalKg: z.coerce.number().min(0.1).max(50).optional(),
  emailNotifications: z.boolean().optional(),
  expiryAlertDays: z.coerce.number().int().min(1).max(14).optional(),
});

// Public health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'smart-pantry-ai' });
});

// --- Auth & Profile ---
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    res.json({
      profile: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        preferredCuisine: user.preferredCuisine,
        dietaryPreference: user.dietaryPreference,
        householdSize: user.householdSize,
        monthlyBudgetInr: safeNumber(user.monthlyBudgetInr),
        monthlyWasteGoalKg: safeNumber(user.monthlyWasteGoalKg),
        emailNotifications: user.emailNotifications,
        expiryAlertDays: user.expiryAlertDays,
      },
    });
  } catch (error) {
    console.error('Error loading user profile:', error);
    sendError(res, 500, 'Could not load profile.');
  }
});

app.put('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'Invalid profile settings.');
      return;
    }

    const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    const d = parsed.data;
    if (d.displayName !== undefined) updates.displayName = d.displayName;
    if (d.preferredCuisine !== undefined) updates.preferredCuisine = d.preferredCuisine;
    if (d.dietaryPreference !== undefined) updates.dietaryPreference = d.dietaryPreference;
    if (d.householdSize !== undefined) updates.householdSize = d.householdSize;
    if (d.monthlyBudgetInr !== undefined) updates.monthlyBudgetInr = d.monthlyBudgetInr.toFixed(2);
    if (d.monthlyWasteGoalKg !== undefined) updates.monthlyWasteGoalKg = d.monthlyWasteGoalKg.toFixed(2);
    if (d.emailNotifications !== undefined) updates.emailNotifications = d.emailNotifications;
    if (d.expiryAlertDays !== undefined) updates.expiryAlertDays = d.expiryAlertDays;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();

    if (d.expiryAlertDays !== undefined) {
      await syncExpirationNotifications(user.id, d.expiryAlertDays);
    }

    res.json({
      profile: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        displayName: updated.displayName,
        role: updated.role,
        preferredCuisine: updated.preferredCuisine,
        dietaryPreference: updated.dietaryPreference,
        householdSize: updated.householdSize,
        monthlyBudgetInr: safeNumber(updated.monthlyBudgetInr),
        monthlyWasteGoalKg: safeNumber(updated.monthlyWasteGoalKg),
        emailNotifications: updated.emailNotifications,
        expiryAlertDays: updated.expiryAlertDays,
      },
    });
  } catch (error) {
    console.error('Error updating profile:', error);
    sendError(res, 500, 'Could not save profile preferences.');
  }
});

// --- Pantry CRUD & Expiration ---
app.get('/api/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const search = typeof req.query['search'] === 'string' ? req.query['search'].trim().toLowerCase() : '';
    const category = typeof req.query['category'] === 'string' ? req.query['category'] : '';
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const sortBy = typeof req.query['sortBy'] === 'string' ? req.query['sortBy'] : 'expirationDate';

    const rows = await db
      .select()
      .from(pantryItems)
      .where(eq(pantryItems.userId, user.id))
      .orderBy(pantryItems.expirationDate);

    let items = rows.map(serializePantryItem);
    if (search) {
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(search) ||
          i.category.toLowerCase().includes(search) ||
          i.storageLocation.toLowerCase().includes(search),
      );
    }
    if (category && category !== 'All') {
      items = items.filter((i) => i.category === category);
    }
    if (statusFilter && statusFilter !== 'all') {
      items = items.filter((i) => i.status === statusFilter);
    }

    if (sortBy === 'name') {
      items.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'price') {
      items.sort((a, b) => b.purchasePriceInr - a.purchasePriceInr);
    } else {
      items.sort((a, b) => a.daysRemaining - b.daysRemaining);
    }

    res.json({ items });
  } catch (error) {
    console.error('Error listing pantry items:', error);
    sendError(res, 500, 'Could not load pantry items.');
  }
});

app.get('/api/items/expiring', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db.select().from(pantryItems).where(eq(pantryItems.userId, user.id));
    const items = rows
      .map(serializePantryItem)
      .filter((i) => i.status === 'expiring_soon' || i.status === 'urgent')
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
    res.json({ items });
  } catch (error) {
    console.error('Error listing expiring items:', error);
    sendError(res, 500, 'Could not load expiring items.');
  }
});

app.get('/api/items/expired', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db.select().from(pantryItems).where(eq(pantryItems.userId, user.id));
    const items = rows
      .map(serializePantryItem)
      .filter((i) => i.status === 'expired')
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
    res.json({ items });
  } catch (error) {
    console.error('Error listing expired items:', error);
    sendError(res, 500, 'Could not load expired items.');
  }
});

app.get('/api/items/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      sendError(res, 400, 'Invalid item ID.');
      return;
    }
    const [row] = await db
      .select()
      .from(pantryItems)
      .where(and(eq(pantryItems.id, id), eq(pantryItems.userId, user.id)))
      .limit(1);
    if (!row) {
      sendError(res, 404, 'Pantry item not found.');
      return;
    }
    res.json({ item: serializePantryItem(row) });
  } catch (error) {
    console.error('Error loading pantry item:', error);
    sendError(res, 500, 'Could not load pantry item.');
  }
});

app.post('/api/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const parsed = pantryItemInputSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, parsed.error.issues[0]?.message || 'Invalid pantry item data.');
      return;
    }

    const d = parsed.data;
    const [created] = await db
      .insert(pantryItems)
      .values({
        userId: user.id,
        name: d.name,
        category: d.category,
        quantity: d.quantity.toFixed(2),
        unit: d.unit,
        purchasePriceInr: d.purchasePriceInr.toFixed(2),
        purchaseDate: d.purchaseDate,
        expirationDate: d.expirationDate,
        storageLocation: d.storageLocation,
        notes: d.notes ?? null,
      })
      .returning();

    // Non-fatal single-item alert check & <= 2-day email trigger
    let emailAlert: Awaited<ReturnType<typeof checkAndSendUrgentEmailForItem>> | undefined;
    try {
      await syncExpirationNotificationForItem(user.id, created, user.expiryAlertDays);
      emailAlert = await checkAndSendUrgentEmailForItem(user.id, created);
    } catch (notifError) {
      console.warn('Non-fatal notification sync failed after adding item:', notifError);
    }

    res.status(201).json({ item: serializePantryItem(created), emailAlert });
  } catch (error) {
    console.error('Error creating pantry item:', error);
    const mapped = mapDbWriteError(error, 'Could not add pantry item.');
    sendError(res, mapped.status, mapped.message);
  }
});

app.put('/api/items/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      sendError(res, 400, 'Invalid item ID.');
      return;
    }
    const parsed = pantryItemInputSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, parsed.error.issues[0]?.message || 'Invalid pantry item data.');
      return;
    }

    const d = parsed.data;
    const [updated] = await db
      .update(pantryItems)
      .set({
        name: d.name,
        category: d.category,
        quantity: d.quantity.toFixed(2),
        unit: d.unit,
        purchasePriceInr: d.purchasePriceInr.toFixed(2),
        purchaseDate: d.purchaseDate,
        expirationDate: d.expirationDate,
        storageLocation: d.storageLocation,
        notes: d.notes ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(pantryItems.id, id), eq(pantryItems.userId, user.id)))
      .returning();

    if (!updated) {
      sendError(res, 404, 'Pantry item not found.');
      return;
    }

    let emailAlert: Awaited<ReturnType<typeof checkAndSendUrgentEmailForItem>> | undefined;
    try {
      await syncExpirationNotificationForItem(user.id, updated, user.expiryAlertDays);
      emailAlert = await checkAndSendUrgentEmailForItem(user.id, updated);
    } catch (notifError) {
      console.warn('Non-fatal notification sync failed after updating item:', notifError);
    }

    res.json({ item: serializePantryItem(updated), emailAlert });
  } catch (error) {
    console.error('Error updating pantry item:', error);
    const mapped = mapDbWriteError(error, 'Could not update pantry item.');
    sendError(res, mapped.status, mapped.message);
  }
});

app.delete('/api/items/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      sendError(res, 400, 'Invalid item ID.');
      return;
    }
    const [deleted] = await db
      .delete(pantryItems)
      .where(and(eq(pantryItems.id, id), eq(pantryItems.userId, user.id)))
      .returning();

    if (!deleted) {
      sendError(res, 404, 'Pantry item not found.');
      return;
    }
    res.json({ deleted: true, id });
  } catch (error) {
    console.error('Error deleting pantry item:', error);
    sendError(res, 500, 'Could not delete pantry item.');
  }
});

// Natural language grocery addition
app.post('/api/ai/parse-groceries', requireAuth, async (req: AuthRequest, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length < 3) {
      sendError(res, 400, 'Please enter a short description of your groceries.');
      return;
    }
    const result = await parseNaturalLanguageGroceries(text);
    res.json(result);
  } catch (error) {
    console.error('Natural language grocery parsing error:', error);
    sendError(res, 500, 'Could not parse grocery text right now.');
  }
});

// Shared validator for base64 image uploads
const imagePayloadSchema = z.object({
  imageBase64: z.string().min(100, 'Image data is empty or too small.').max(8_000_000, 'Image is too large (max ~5 MB).'),
  mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
});

function extractCleanBase64(input: string): string {
  const commaIdx = input.indexOf(',');
  const raw = input.startsWith('data:') && commaIdx !== -1 ? input.slice(commaIdx + 1) : input;
  return raw.replace(/\s+/g, '');
}

// Receipt OCR scanning (Gemini multimodal)
app.post('/api/ai/scan-receipt', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = imagePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, parsed.error.issues[0]?.message || 'Upload a valid JPEG, PNG, or WebP receipt image.');
      return;
    }
    const cleanData = extractCleanBase64(parsed.data.imageBase64);
    const result = await scanGroceryReceipt(cleanData, parsed.data.mimeType);
    res.json(result);
  } catch (error) {
    console.error('Receipt OCR error:', error);
    const msg = error instanceof Error ? error.message : 'Could not scan receipt image.';
    sendError(res, msg.includes('Gemini API key') ? 503 : 500, msg);
  }
});

// Grocery photo / image recognition (Gemini multimodal)
app.post('/api/ai/recognize-image', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = imagePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, parsed.error.issues[0]?.message || 'Upload a valid JPEG, PNG, or WebP grocery photo.');
      return;
    }
    const cleanData = extractCleanBase64(parsed.data.imageBase64);
    const result = await recognizeGroceriesFromImage(cleanData, parsed.data.mimeType);
    res.json(result);
  } catch (error) {
    console.error('Grocery image recognition error:', error);
    const msg = error instanceof Error ? error.message : 'Could not recognize groceries from this photo.';
    sendError(res, msg.includes('Gemini API key') ? 503 : 500, msg);
  }
});

// Read barcode digits + product label from photo (Gemini fallback when live camera BarcodeDetector isn't available)
app.post('/api/ai/read-barcode', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = imagePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, parsed.error.issues[0]?.message || 'Upload a valid JPEG, PNG, or WebP barcode image.');
      return;
    }
    const cleanData = extractCleanBase64(parsed.data.imageBase64);
    const vision = await readBarcodeFromImage(cleanData, parsed.data.mimeType);
    if (vision.barcode) {
      const lookup = await lookupBarcodeProduct(vision.barcode);
      if (lookup.found && lookup.item) {
        res.json({
          found: true,
          barcode: lookup.barcode,
          source: 'open_food_facts',
          item: lookup.item,
        });
        return;
      }
    }
    if (vision.productName) {
      const today = getTodayIso();
      res.json({
        found: true,
        barcode: vision.barcode ?? '',
        source: 'ai_label',
        item: {
          name: vision.productName,
          category: vision.category ?? 'Other',
          quantity: vision.quantity ?? 1,
          unit: vision.unit ?? 'packets',
          purchasePriceInr: vision.estimatedPriceInr ?? 0,
          purchaseDate: today,
          expirationDate: addDaysIso(today, vision.daysUntilExpiry ?? 60),
          storageLocation: vision.storageLocation ?? 'Pantry Shelf',
          notes: vision.barcode ? `Barcode: ${vision.barcode}` : 'Scanned from package label',
        },
      });
      return;
    }
    res.json({
      found: false,
      barcode: vision.barcode ?? '',
      source: 'not_found',
      item: null,
    });
  } catch (error) {
    console.error('Barcode image read error:', error);
    const msg = error instanceof Error ? error.message : 'Could not read barcode from image.';
    sendError(res, msg.includes('Gemini API key') ? 503 : 500, msg);
  }
});

// Direct barcode lookup via Open Food Facts
app.get('/api/barcode/:code', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawCode = String(req.params['code'] ?? '');
    const result = await lookupBarcodeProduct(rawCode);
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Invalid barcode.';
    sendError(res, 400, msg);
  }
});

// --- Consumption & Waste Tracking ---
app.get('/api/consumption', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const typeFilter = typeof req.query['type'] === 'string' ? req.query['type'] : '';
    const rows = await db
      .select()
      .from(consumptionRecords)
      .where(eq(consumptionRecords.userId, user.id))
      .orderBy(desc(consumptionRecords.recordDate), desc(consumptionRecords.id))
      .limit(100);

    const records = rows
      .filter((r) => !typeFilter || typeFilter === 'all' || r.recordType === typeFilter)
      .map((r) => ({
        id: r.id,
        pantryItemId: r.pantryItemId,
        itemName: r.itemName,
        category: r.category,
        recordType: r.recordType as 'consumed' | 'wasted',
        quantity: safeNumber(r.quantity),
        unit: r.unit,
        weightKgEquivalent: safeNumber(r.weightKgEquivalent),
        estimatedValueInr: safeNumber(r.estimatedValueInr),
        reason: r.reason,
        recordDate: r.recordDate,
        notes: r.notes,
        createdAt: r.createdAt.toISOString(),
      }));

    res.json({ records });
  } catch (error) {
    console.error('Error loading consumption logs:', error);
    sendError(res, 500, 'Could not load consumption history.');
  }
});

app.post('/api/consumption', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const parsed = consumptionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, parsed.error.issues[0]?.message || 'Invalid consumption record.');
      return;
    }

    const d = parsed.data;
    let computedValue = d.estimatedValueInr;
    let linkedPantryItemId: number | null = null;

    if (d.pantryItemId) {
      const [item] = await db
        .select()
        .from(pantryItems)
        .where(and(eq(pantryItems.id, d.pantryItemId), eq(pantryItems.userId, user.id)))
        .limit(1);

      if (item) {
        linkedPantryItemId = item.id;
        const currentQty = safeNumber(item.quantity);
        const totalPrice = safeNumber(item.purchasePriceInr);
        if (!computedValue && currentQty > 0) {
          computedValue = Number(((totalPrice / currentQty) * Math.min(d.quantity, currentQty)).toFixed(2));
        }
        if (d.deductFromPantry) {
          const remaining = currentQty - d.quantity;
          if (remaining <= 0.01) {
            await db.delete(pantryItems).where(and(eq(pantryItems.id, item.id), eq(pantryItems.userId, user.id)));
            linkedPantryItemId = null;
          } else {
            const newPrice = currentQty > 0 ? (totalPrice * remaining) / currentQty : 0;
            await db
              .update(pantryItems)
              .set({
                quantity: remaining.toFixed(2),
                purchasePriceInr: newPrice.toFixed(2),
                updatedAt: new Date(),
              })
              .where(and(eq(pantryItems.id, item.id), eq(pantryItems.userId, user.id)));
          }
        }
      }
    }

    const weightKg = convertToKgEquivalent(d.quantity, d.unit);

    const [created] = await db
      .insert(consumptionRecords)
      .values({
        userId: user.id,
        pantryItemId: linkedPantryItemId,
        itemName: d.itemName,
        category: d.category,
        recordType: d.recordType,
        quantity: d.quantity.toFixed(2),
        unit: d.unit,
        weightKgEquivalent: weightKg.toFixed(3),
        estimatedValueInr: computedValue.toFixed(2),
        reason: d.recordType === 'wasted' ? d.reason || 'Expired before use' : null,
        recordDate: d.recordDate,
        notes: d.notes ?? null,
      })
      .returning();

    res.status(201).json({
      record: {
        ...created,
        quantity: safeNumber(created.quantity),
        weightKgEquivalent: safeNumber(created.weightKgEquivalent),
        estimatedValueInr: safeNumber(created.estimatedValueInr),
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Error recording consumption/waste:', error);
    sendError(res, 500, 'Could not record entry.');
  }
});

app.get('/api/consumption/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db
      .select()
      .from(consumptionRecords)
      .where(eq(consumptionRecords.userId, user.id));

    const currentMonth = getTodayIso().slice(0, 7);
    const monthRows = rows.filter((r) => r.recordDate.startsWith(currentMonth));

    const totalConsumedKg = rows
      .filter((r) => r.recordType === 'consumed')
      .reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);
    const totalWastedKg = rows
      .filter((r) => r.recordType === 'wasted')
      .reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);
    const moneySavedInr = rows
      .filter((r) => r.recordType === 'consumed')
      .reduce((acc, r) => acc + safeNumber(r.estimatedValueInr), 0);
    const moneyWastedInr = rows
      .filter((r) => r.recordType === 'wasted')
      .reduce((acc, r) => acc + safeNumber(r.estimatedValueInr), 0);

    const monthWasteKg = monthRows
      .filter((r) => r.recordType === 'wasted')
      .reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);

    const totalFoodKg = totalConsumedKg + totalWastedKg;
    const wasteReductionPct =
      totalFoodKg > 0 ? Number(((totalConsumedKg / totalFoodKg) * 100).toFixed(1)) : 100;

    res.json({
      totalPurchasedKg: Number(totalFoodKg.toFixed(2)),
      totalConsumedKg: Number(totalConsumedKg.toFixed(2)),
      totalWastedKg: Number(totalWastedKg.toFixed(2)),
      monthWasteKg: Number(monthWasteKg.toFixed(2)),
      moneySavedInr: Number(moneySavedInr.toFixed(0)),
      moneyWastedInr: Number(moneyWastedInr.toFixed(0)),
      wasteReductionPct,
    });
  } catch (error) {
    console.error('Error computing consumption summary:', error);
    sendError(res, 500, 'Could not load summary.');
  }
});

// --- Recipes & AI Recipe Studio ---
async function hydrateRecipes(userId: number) {
  const recipeRows = await db
    .select()
    .from(recipes)
    .where(eq(recipes.userId, userId))
    .orderBy(desc(recipes.createdAt));

  if (recipeRows.length === 0) return [];

  const recipeIds = recipeRows.map((r) => r.id);
  const allIngredients = await db
    .select()
    .from(recipeIngredients)
    .where(inArray(recipeIngredients.recipeId, recipeIds));
  const ingMap = new Map<number, typeof allIngredients>();
  for (const ing of allIngredients) {
    const arr = ingMap.get(ing.recipeId) ?? [];
    arr.push(ing);
    ingMap.set(ing.recipeId, arr);
  }

  return recipeRows.map((r) => ({
    id: r.id,
    title: r.title,
    cuisine: r.cuisine,
    description: r.description,
    prepTimeMinutes: r.prepTimeMinutes,
    servings: r.servings,
    estimatedCostInr: safeNumber(r.estimatedCostInr),
    dietaryType: r.dietaryType,
    expiringIngredientsUsed: r.expiringIngredientsUsed ?? [],
    expiringBenefitSummary: r.expiringBenefitSummary,
    instructions: r.instructions ?? [],
    source: r.source as 'ai' | 'rule_based',
    isSaved: r.isSaved,
    imageUrl: r.imageUrl,
    ingredients: (ingMap.get(r.id) ?? []).map((ing) => ({
      id: ing.id,
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit,
      isAvailable: ing.isAvailable,
      substitute: ing.substitute,
      pantryItemId: ing.pantryItemId,
    })),
    createdAt: r.createdAt.toISOString(),
  }));
}

app.get('/api/recipes/suggest', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const [saved, itemRows] = await Promise.all([
      hydrateRecipes(user.id),
      db.select().from(pantryItems).where(eq(pantryItems.userId, user.id)),
    ]);

    const candidates = itemRows.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      quantity: safeNumber(i.quantity),
      unit: i.unit,
      daysRemaining: getDaysRemaining(i.expirationDate),
    }));

    const quickSuggestions =
      candidates.length > 0
        ? generateRuleBasedRecipes(
            candidates,
            user.preferredCuisine,
            user.dietaryPreference,
          )
        : [];

    res.json({ saved, suggestions: quickSuggestions });
  } catch (error) {
    console.error('Error fetching recipe suggestions:', error);
    sendError(res, 500, 'Could not load recipe suggestions.');
  }
});

app.post('/api/recipes/ai-generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const schema = z.object({
      selectedIngredientNames: z.array(z.string()).default([]),
      cuisine: z.string().default(user.preferredCuisine),
      dietaryPreference: z.string().default(user.dietaryPreference),
      maxPrepMinutes: z.coerce.number().int().min(10).max(180).default(40),
      maxBudgetInr: z.coerce.number().min(30).max(2000).default(200),
      onlyExpiring: z.boolean().default(false),
      customPrompt: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'Invalid recipe generation options.');
      return;
    }

    const itemRows = await db.select().from(pantryItems).where(eq(pantryItems.userId, user.id));
    const candidates = itemRows.map((i) => ({
      id: i.id,
      name: i.name,
      category: i.category,
      quantity: safeNumber(i.quantity),
      unit: i.unit,
      daysRemaining: getDaysRemaining(i.expirationDate),
    }));

    const result = await generateSmartRecipes({
      pantry: candidates,
      selectedIngredientNames: parsed.data.selectedIngredientNames,
      preferredCuisine: parsed.data.cuisine,
      dietaryPreference: parsed.data.dietaryPreference,
      maxPrepMinutes: parsed.data.maxPrepMinutes,
      maxBudgetInr: parsed.data.maxBudgetInr,
      onlyExpiring: parsed.data.onlyExpiring,
      customPrompt: parsed.data.customPrompt,
    });

    // Save generated recipes so user can revisit, confirm cooking, or add missing items
    const savedRecipes = [];
    for (const r of result.recipes) {
      const [inserted] = await db
        .insert(recipes)
        .values({
          userId: user.id,
          title: r.title,
          cuisine: r.cuisine,
          description: r.description,
          prepTimeMinutes: r.prepTimeMinutes,
          servings: r.servings,
          estimatedCostInr: r.estimatedCostInr.toFixed(2),
          dietaryType: r.dietaryType,
          expiringIngredientsUsed: r.expiringIngredientsUsed,
          expiringBenefitSummary: r.expiringBenefitSummary,
          instructions: r.instructions,
          source: r.source,
          isSaved: true,
          imageUrl: r.imageUrl ?? null,
        })
        .returning();

      if (r.ingredients.length > 0) {
        await db.insert(recipeIngredients).values(
          r.ingredients.map((ing) => ({
            recipeId: inserted.id,
            pantryItemId: ing.pantryItemId ?? null,
            name: ing.name,
            quantity: ing.quantity,
            unit: ing.unit,
            isAvailable: ing.isAvailable,
            substitute: ing.substitute ?? null,
          })),
        );
      }

      savedRecipes.push({
        ...r,
        id: inserted.id,
        isSaved: true,
        createdAt: inserted.createdAt.toISOString(),
      });
    }

    res.json({
      source: result.source,
      notice: result.notice,
      recipes: savedRecipes,
    });
  } catch (error) {
    console.error('Error generating recipes:', error);
    sendError(res, 500, 'Could not generate recipes right now.');
  }
});

// Explicit user confirmation to cook a recipe and deduct matched ingredients
app.post('/api/recipes/:id/confirm-cooked', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const recipeId = Number(req.params['id']);
    if (!Number.isInteger(recipeId) || recipeId <= 0) {
      sendError(res, 400, 'Invalid recipe ID.');
      return;
    }

    const [recipe] = await db
      .select()
      .from(recipes)
      .where(and(eq(recipes.id, recipeId), eq(recipes.userId, user.id)))
      .limit(1);

    if (!recipe) {
      sendError(res, 404, 'Recipe not found.');
      return;
    }

    const ingredients = await db
      .select()
      .from(recipeIngredients)
      .where(and(eq(recipeIngredients.recipeId, recipeId), eq(recipeIngredients.isAvailable, true)));

    let loggedCount = 0;
    const today = getTodayIso();

    for (const ing of ingredients) {
      if (!ing.pantryItemId) continue;
      const [item] = await db
        .select()
        .from(pantryItems)
        .where(and(eq(pantryItems.id, ing.pantryItemId), eq(pantryItems.userId, user.id)))
        .limit(1);
      if (!item) continue;

      const availQty = safeNumber(item.quantity);
      const deductQty = Math.min(availQty, Math.max(0.25, Number((availQty * 0.35).toFixed(2))));
      const valueUsed = availQty > 0 ? (safeNumber(item.purchasePriceInr) * deductQty) / availQty : 0;

      await db.insert(consumptionRecords).values({
        userId: user.id,
        pantryItemId: item.id,
        itemName: item.name,
        category: item.category,
        recordType: 'consumed',
        quantity: deductQty.toFixed(2),
        unit: item.unit,
        weightKgEquivalent: convertToKgEquivalent(deductQty, item.unit).toFixed(3),
        estimatedValueInr: valueUsed.toFixed(2),
        reason: null,
        recordDate: today,
        notes: `Cooked: ${recipe.title}`,
      });

      const remaining = availQty - deductQty;
      if (remaining <= 0.05) {
        await db.delete(pantryItems).where(and(eq(pantryItems.id, item.id), eq(pantryItems.userId, user.id)));
      } else {
        await db
          .update(pantryItems)
          .set({
            quantity: remaining.toFixed(2),
            purchasePriceInr: Math.max(0, safeNumber(item.purchasePriceInr) - valueUsed).toFixed(2),
            updatedAt: new Date(),
          })
          .where(and(eq(pantryItems.id, item.id), eq(pantryItems.userId, user.id)));
      }
      loggedCount += 1;
    }

    res.json({ confirmed: true, loggedCount, title: recipe.title });
  } catch (error) {
    console.error('Error confirming cooked recipe:', error);
    sendError(res, 500, 'Could not deduct ingredients.');
  }
});

// Natural language kitchen Q&A
app.post('/api/ai/query', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question || question.length < 3) {
      sendError(res, 400, 'Please enter a kitchen question.');
      return;
    }
    const items = await db.select().from(pantryItems).where(eq(pantryItems.userId, user.id));
    const summary = items
      .map((i) => `- ${i.name}: ${i.quantity} ${i.unit}, expires ${i.expirationDate}`)
      .join('\n');
    const answer = await answerPantryQuery(question, summary || 'Empty pantry', user.preferredCuisine);
    res.json({ answer });
  } catch (error) {
    console.error('AI query error:', error);
    const msg = error instanceof Error ? error.message : 'Unable to answer right now.';
    sendError(res, 502, msg);
  }
});

// --- Smart Shopping Lists ---
async function ensureActiveShoppingList(userId: number) {
  const existing = await db
    .select()
    .from(shoppingLists)
    .where(and(eq(shoppingLists.userId, userId), eq(shoppingLists.status, 'active')))
    .limit(1);
  if (existing[0]) return existing[0];
  const [created] = await db
    .insert(shoppingLists)
    .values({ userId, name: 'Weekly Household List', status: 'active' })
    .returning();
  return created;
}

app.get('/api/shopping-lists', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const active = await ensureActiveShoppingList(user.id);
    const [items, pantry] = await Promise.all([
      db
        .select()
        .from(shoppingListItems)
        .where(and(eq(shoppingListItems.shoppingListId, active.id), eq(shoppingListItems.userId, user.id)))
        .orderBy(shoppingListItems.isPurchased, desc(shoppingListItems.id)),
      db.select().from(pantryItems).where(eq(pantryItems.userId, user.id)),
    ]);

    const pantryNames = pantry.map((p) => p.name.toLowerCase());

    const enriched = items.map((item) => {
      const inPantry = pantryNames.some(
        (pn) => pn.includes(item.itemName.toLowerCase()) || item.itemName.toLowerCase().includes(pn),
      );
      return {
        id: item.id,
        shoppingListId: item.shoppingListId,
        itemName: item.itemName,
        category: item.category,
        quantity: safeNumber(item.quantity),
        unit: item.unit,
        estimatedPriceInr: safeNumber(item.estimatedPriceInr),
        isPurchased: item.isPurchased,
        alreadyInPantry: inPantry,
        source: item.source,
        reason: item.reason,
      };
    });

    const totalEstimatedInr = enriched.reduce((acc, i) => acc + i.estimatedPriceInr, 0);
    const pendingEstimatedInr = enriched
      .filter((i) => !i.isPurchased)
      .reduce((acc, i) => acc + i.estimatedPriceInr, 0);

    res.json({
      list: active,
      items: enriched,
      totalEstimatedInr: Number(totalEstimatedInr.toFixed(0)),
      pendingEstimatedInr: Number(pendingEstimatedInr.toFixed(0)),
    });
  } catch (error) {
    console.error('Error loading shopping list:', error);
    sendError(res, 500, 'Could not load shopping list.');
  }
});

app.post('/api/shopping-lists/:id/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const listId = Number(req.params['id']);
    const schema = z.object({
      itemName: z.string().trim().min(1).max(120),
      category: z.string().trim().min(1).max(60).default('Other'),
      quantity: z.coerce.number().positive().max(1000).default(1),
      unit: z.string().trim().min(1).max(30).default('packets'),
      estimatedPriceInr: z.coerce.number().min(0).max(50000).default(0),
      source: z.enum(['manual', 'recipe', 'ai_suggested']).default('manual'),
      reason: z.string().max(200).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendError(res, 400, 'Invalid shopping item.');
      return;
    }

    const active =
      listId > 0
        ? (
            await db
              .select()
              .from(shoppingLists)
              .where(and(eq(shoppingLists.id, listId), eq(shoppingLists.userId, user.id)))
              .limit(1)
          )[0] ?? (await ensureActiveShoppingList(user.id))
        : await ensureActiveShoppingList(user.id);

    const pantry = await db.select().from(pantryItems).where(eq(pantryItems.userId, user.id));
    const alreadyInPantry = pantry.some((p) =>
      p.name.toLowerCase().includes(parsed.data.itemName.toLowerCase()),
    );

    const [created] = await db
      .insert(shoppingListItems)
      .values({
        shoppingListId: active.id,
        userId: user.id,
        itemName: parsed.data.itemName,
        category: parsed.data.category,
        quantity: parsed.data.quantity.toFixed(2),
        unit: parsed.data.unit,
        estimatedPriceInr: parsed.data.estimatedPriceInr.toFixed(2),
        isPurchased: false,
        alreadyInPantry,
        source: parsed.data.source,
        reason: parsed.data.reason ?? null,
      })
      .returning();

    res.status(201).json({
      item: {
        ...created,
        quantity: safeNumber(created.quantity),
        estimatedPriceInr: safeNumber(created.estimatedPriceInr),
      },
    });
  } catch (error) {
    console.error('Error adding shopping item:', error);
    sendError(res, 500, 'Could not add shopping item.');
  }
});

app.post('/api/shopping-lists/ai-suggest', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const active = await ensureActiveShoppingList(user.id);
    const [pantry, consumed, existingItems] = await Promise.all([
      db.select().from(pantryItems).where(eq(pantryItems.userId, user.id)),
      db.select().from(consumptionRecords).where(eq(consumptionRecords.userId, user.id)),
      db.select().from(shoppingListItems).where(eq(shoppingListItems.shoppingListId, active.id)),
    ]);

    const pantryNames = pantry.map((p) => p.name);
    const freqNames = Array.from(
      new Set(consumed.filter((c) => c.recordType === 'consumed').map((c) => c.itemName)),
    ).slice(0, 10);

    const result = await generateSmartShoppingSuggestions(pantryNames, freqNames, user.preferredCuisine);
    const existingLower = new Set(existingItems.map((i) => i.itemName.toLowerCase()));

    const added = [];
    for (const s of result.suggestions) {
      if (existingLower.has(s.itemName.toLowerCase())) continue;
      const [row] = await db
        .insert(shoppingListItems)
        .values({
          shoppingListId: active.id,
          userId: user.id,
          itemName: s.itemName,
          category: s.category,
          quantity: s.quantity.toFixed(2),
          unit: s.unit,
          estimatedPriceInr: s.estimatedPriceInr.toFixed(2),
          isPurchased: false,
          alreadyInPantry: false,
          source: 'ai_suggested',
          reason: s.reason,
        })
        .returning();
      added.push(row);
    }

    res.json({ source: result.source, addedCount: added.length });
  } catch (error) {
    console.error('Error generating smart shopping list:', error);
    sendError(res, 500, 'Could not generate smart suggestions.');
  }
});

app.put('/api/shopping-lists/items/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const itemId = Number(req.params['itemId']);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      sendError(res, 400, 'Invalid shopping item ID.');
      return;
    }

    const isPurchased = Boolean(req.body?.isPurchased);
    const [updated] = await db
      .update(shoppingListItems)
      .set({ isPurchased })
      .where(and(eq(shoppingListItems.id, itemId), eq(shoppingListItems.userId, user.id)))
      .returning();

    if (!updated) {
      sendError(res, 404, 'Shopping item not found.');
      return;
    }

    res.json({
      item: {
        ...updated,
        quantity: safeNumber(updated.quantity),
        estimatedPriceInr: safeNumber(updated.estimatedPriceInr),
      },
    });
  } catch (error) {
    console.error('Error updating shopping item:', error);
    sendError(res, 500, 'Could not update shopping item.');
  }
});

app.delete('/api/shopping-lists/items/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const itemId = Number(req.params['itemId']);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      sendError(res, 400, 'Invalid shopping item ID.');
      return;
    }
    const [deleted] = await db
      .delete(shoppingListItems)
      .where(and(eq(shoppingListItems.id, itemId), eq(shoppingListItems.userId, user.id)))
      .returning();
    if (!deleted) {
      sendError(res, 404, 'Shopping item not found.');
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    console.error('Error deleting shopping item:', error);
    sendError(res, 500, 'Could not remove shopping item.');
  }
});

// --- Notifications ---
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    await syncExpirationNotifications(user.id, user.expiryAlertDays);
    const rows = await listUserNotifications(user.id);
    const unreadCount = rows.filter((n) => !n.isRead).length;
    res.json({ notifications: rows, unreadCount });
  } catch (error) {
    console.error('Error loading notifications:', error);
    sendError(res, 500, 'Could not load notifications.');
  }
});

app.get('/api/notifications/email-status', requireAuth, async (_req: AuthRequest, res) => {
  res.json(getSchedulerStatus());
});

app.post('/api/notifications/run-check', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const result = await runExpirationCheckForUser(user.id, { sendEmailIfNew: true });
    res.json(result);
  } catch (error) {
    console.error('Manual expiration check failed:', error);
    sendError(res, 500, 'Could not run expiration check right now.');
  }
});

app.post('/api/notifications/send-digest', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    if (!user.email) {
      sendError(res, 400, 'No email address is attached to this account.');
      return;
    }
    const items = await getUserExpiringDigestItems(user.id, EMAIL_URGENT_DAYS);
    const result = await sendExpirationDigestEmail(user.email, user.displayName, items);
    res.json(result);
  } catch (error) {
    console.error('Failed to send expiration digest email:', error);
    const msg = error instanceof Error ? error.message : 'Could not send expiration digest email.';
    sendError(res, 502, msg);
  }
});

app.put('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    await markAllNotificationsRead(user.id);
    res.json({ success: true });
  } catch (error) {
    console.error('Error marking all notifications read:', error);
    sendError(res, 500, 'Could not update notifications.');
  }
});

app.put('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      sendError(res, 400, 'Invalid notification ID.');
      return;
    }
    const updated = await markNotificationRead(user.id, id);
    if (!updated) {
      sendError(res, 404, 'Notification not found.');
      return;
    }
    res.json({ notification: updated });
  } catch (error) {
    console.error('Error marking notification read:', error);
    sendError(res, 500, 'Could not mark notification read.');
  }
});

// --- Analytics & Gamification ---
app.get('/api/analytics/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    await syncExpirationNotifications(user.id, user.expiryAlertDays);

    const [pantryRows, records, notifRows, gamification] = await Promise.all([
      db.select().from(pantryItems).where(eq(pantryItems.userId, user.id)),
      db.select().from(consumptionRecords).where(eq(consumptionRecords.userId, user.id)),
      listUserNotifications(user.id),
      evaluateAndGetAchievements(user.id),
    ]);

    const items = pantryRows.map(serializePantryItem);
    const expiringItems = items
      .filter((i) => i.status === 'expiring_soon' || i.status === 'urgent')
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
    const expiredItems = items.filter((i) => i.status === 'expired');

    const now = new Date();
    const currentMonthKey = getTodayIso().slice(0, 7);
    const prevDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const prevMonthKey = prevDate.toISOString().slice(0, 7);

    const monthlyInventorySpend = items
      .filter((i) => i.purchaseDate.startsWith(currentMonthKey))
      .reduce((acc, i) => acc + i.purchasePriceInr, 0);
    const monthlyConsumedSpend = records
      .filter((r) => r.recordType === 'consumed' && r.recordDate.startsWith(currentMonthKey))
      .reduce((acc, r) => acc + safeNumber(r.estimatedValueInr), 0);

    const currentMonthWasteKg = records
      .filter((r) => r.recordType === 'wasted' && r.recordDate.startsWith(currentMonthKey))
      .reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);
    const prevMonthWasteKg = records
      .filter((r) => r.recordType === 'wasted' && r.recordDate.startsWith(prevMonthKey))
      .reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);

    const vegWasteMonthKg = records
      .filter(
        (r) =>
          r.recordType === 'wasted' &&
          r.recordDate.startsWith(currentMonthKey) &&
          r.category === 'Vegetables',
      )
      .reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);

    const totalConsumedValue = records
      .filter((r) => r.recordType === 'consumed')
      .reduce((acc, r) => acc + safeNumber(r.estimatedValueInr), 0);
    const totalWastedValue = records
      .filter((r) => r.recordType === 'wasted')
      .reduce((acc, r) => acc + safeNumber(r.estimatedValueInr), 0);

    const wasteDeltaPct =
      prevMonthWasteKg > 0
        ? Math.round(((currentMonthWasteKg - prevMonthWasteKg) / prevMonthWasteKg) * 100)
        : 0;

    // Intelligent data-driven insights
    const insights: string[] = [];
    if (expiringItems.length > 0) {
      const topNames = expiringItems.slice(0, 2).map((i) => i.name).join(' and ');
      insights.push(`Use ${topNames} within the next 48–72 hours to avoid unnecessary waste.`);
    }
    if (prevMonthWasteKg > 0 && wasteDeltaPct < 0) {
      insights.push(
        `Your recorded food waste decreased by ${Math.abs(wasteDeltaPct)}% compared to last month.`,
      );
    } else if (vegWasteMonthKg > 0) {
      insights.push(
        `You logged ${vegWasteMonthKg.toFixed(2)} kg of wasted vegetables this month — try storing greens wrapped in cotton cloth.`,
      );
    }
    if (totalConsumedValue > 0) {
      insights.push(
        `You have turned ₹${Math.round(totalConsumedValue).toLocaleString('en-IN')} worth of tracked groceries into meals.`,
      );
    }

    res.json({
      summary: {
        totalPantryItems: items.length,
        expiringSoonCount: expiringItems.length,
        expiredCount: expiredItems.length,
        monthlyGrocerySpendInr: Math.round(monthlyInventorySpend + monthlyConsumedSpend * 0.25),
        monthlyWasteKg: Number(currentMonthWasteKg.toFixed(2)),
        totalWasteKg: Number(
          records
            .filter((r) => r.recordType === 'wasted')
            .reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0)
            .toFixed(2),
        ),
        moneySavedInr: Math.round(totalConsumedValue),
        moneyWastedInr: Math.round(totalWastedValue),
        wasteDeltaPct,
        unreadNotifications: notifRows.filter((n) => !n.isRead).length,
        sustainabilityScore: gamification.sustainabilityScore,
        monthlyBudgetInr: safeNumber(user.monthlyBudgetInr),
        monthlyWasteGoalKg: safeNumber(user.monthlyWasteGoalKg),
      },
      expiringItems: expiringItems.slice(0, 5),
      expiredItems: expiredItems.slice(0, 5),
      insights,
      suggestedRecipes:
        items.length > 0
          ? generateRuleBasedRecipes(
              items.map((i) => ({
                id: i.id,
                name: i.name,
                category: i.category,
                quantity: i.quantity,
                unit: i.unit,
                daysRemaining: i.daysRemaining,
              })),
              user.preferredCuisine,
              user.dietaryPreference,
            ).slice(0, 2)
          : [],
    });
  } catch (error) {
    console.error('Error building dashboard:', error);
    sendError(res, 500, 'Could not load dashboard metrics.');
  }
});

app.get('/api/analytics/waste-trends', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const records = await db
      .select()
      .from(consumptionRecords)
      .where(eq(consumptionRecords.userId, user.id));

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const buckets: Array<{ key: string; month: string; consumedKg: number; wastedKg: number; spendInr: number; wastedInr: number }> = [];

    const now = new Date();
    for (let offset = 3; offset >= 0; offset--) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
      const key = dt.toISOString().slice(0, 7);
      buckets.push({
        key,
        month: `${monthNames[dt.getUTCMonth()]} ${String(dt.getUTCFullYear()).slice(2)}`,
        consumedKg: 0,
        wastedKg: 0,
        spendInr: 0,
        wastedInr: 0,
      });
    }

    const wastedByItem = new Map<string, { itemName: string; wastedKg: number; wastedInr: number }>();

    for (const r of records) {
      const key = r.recordDate.slice(0, 7);
      const bucket = buckets.find((b) => b.key === key);
      const kg = safeNumber(r.weightKgEquivalent);
      const val = safeNumber(r.estimatedValueInr);
      if (bucket) {
        if (r.recordType === 'consumed') {
          bucket.consumedKg = Number((bucket.consumedKg + kg).toFixed(2));
          bucket.spendInr = Math.round(bucket.spendInr + val);
        } else {
          bucket.wastedKg = Number((bucket.wastedKg + kg).toFixed(2));
          bucket.wastedInr = Math.round(bucket.wastedInr + val);
          bucket.spendInr = Math.round(bucket.spendInr + val);
        }
      }
      if (r.recordType === 'wasted') {
        const entry = wastedByItem.get(r.itemName) ?? { itemName: r.itemName, wastedKg: 0, wastedInr: 0 };
        entry.wastedKg = Number((entry.wastedKg + kg).toFixed(2));
        entry.wastedInr = Math.round(entry.wastedInr + val);
        wastedByItem.set(r.itemName, entry);
      }
    }

    const topWasted = Array.from(wastedByItem.values())
      .sort((a, b) => b.wastedKg - a.wastedKg)
      .slice(0, 5);

    res.json({ trends: buckets, topWasted });
  } catch (error) {
    console.error('Error building waste trends:', error);
    sendError(res, 500, 'Could not load waste trends.');
  }
});

app.get('/api/analytics/category-distribution', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const rows = await db.select().from(pantryItems).where(eq(pantryItems.userId, user.id));
    const map = new Map<string, { category: string; count: number; valueInr: number }>();

    for (const row of rows) {
      const entry = map.get(row.category) ?? { category: row.category, count: 0, valueInr: 0 };
      entry.count += 1;
      entry.valueInr = Math.round(entry.valueInr + safeNumber(row.purchasePriceInr));
      map.set(row.category, entry);
    }

    res.json({ distribution: Array.from(map.values()).sort((a, b) => b.count - a.count) });
  } catch (error) {
    console.error('Error building category distribution:', error);
    sendError(res, 500, 'Could not load category distribution.');
  }
});

app.get('/api/achievements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const data = await evaluateAndGetAchievements(user.id);
    res.json(data);
  } catch (error) {
    console.error('Error loading achievements:', error);
    sendError(res, 500, 'Could not load achievements.');
  }
});

app.get('/api/achievements/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    const data = await evaluateAndGetAchievements(user.id);
    res.json(data);
  } catch (error) {
    console.error('Error loading achievement progress:', error);
    sendError(res, 500, 'Could not load achievement progress.');
  }
});

// Helper: keep unused import clean
void addDaysIso;

// --- Vite Dev Middleware / Production Static Assets ---
async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Pantry AI server listening on http://0.0.0.0:${PORT}`);
    startExpirationScheduler();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
