import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  consumptionRecords,
  pantryItems,
  recipeIngredients,
  recipes,
  shoppingListItems,
  shoppingLists,
  users,
} from '../../db/schema.ts';
import { addDaysIso, getTodayIso } from './pantryHelpers.ts';
import { ensureAchievementsCatalog } from './gamificationService.ts';
import { syncExpirationNotifications } from './notificationService.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const cleanName = (displayName || email.split('@')[0] || 'Household Member').trim();
    const [existing] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

    if (existing) {
      if (existing.email !== email && email) {
        const [updated] = await db
          .update(users)
          .set({ email, updatedAt: new Date() })
          .where(eq(users.id, existing.id))
          .returning();
        return updated;
      }
      return existing;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: cleanName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function seedStarterHouseholdData(userId: number) {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || user.hasSeededSampleData) {
      return;
    }

    await ensureAchievementsCatalog();
    const today = getTodayIso();

    const samplePantry = [
      { name: 'Fresh Spinach (Palak)', category: 'Vegetables', quantity: '1.00', unit: 'bunches', purchasePriceInr: '40.00', purchaseDate: addDaysIso(today, -4), expirationDate: addDaysIso(today, 1), storageLocation: 'Refrigerator', notes: 'Great for Aloo Palak or Palak Paneer' },
      { name: 'Ripe Tomatoes', category: 'Vegetables', quantity: '1.00', unit: 'kg', purchasePriceInr: '55.00', purchaseDate: addDaysIso(today, -5), expirationDate: addDaysIso(today, 2), storageLocation: 'Vegetable Basket', notes: 'Use in Andhra Tomato Dal or curry' },
      { name: 'Fresh Paneer', category: 'Dairy', quantity: '250.00', unit: 'grams', purchasePriceInr: '115.00', purchaseDate: addDaysIso(today, -3), expirationDate: addDaysIso(today, 2), storageLocation: 'Refrigerator', notes: 'Malai paneer block' },
      { name: 'Full Cream Milk', category: 'Dairy', quantity: '1.00', unit: 'litres', purchasePriceInr: '68.00', purchaseDate: addDaysIso(today, -2), expirationDate: addDaysIso(today, 3), storageLocation: 'Refrigerator', notes: 'Morning tea & curd setting' },
      { name: 'Homestyle Curd (Dahi)', category: 'Dairy', quantity: '400.00', unit: 'grams', purchasePriceInr: '45.00', purchaseDate: addDaysIso(today, -3), expirationDate: addDaysIso(today, 4), storageLocation: 'Refrigerator', notes: 'For raita and curd rice' },
      { name: 'Yelakki Bananas', category: 'Fruits', quantity: '6.00', unit: 'pieces', purchasePriceInr: '60.00', purchaseDate: addDaysIso(today, -4), expirationDate: addDaysIso(today, 3), storageLocation: 'Countertop', notes: 'Ripening fast — smoothie friendly' },
      { name: 'Alphonso Mangoes', category: 'Fruits', quantity: '3.00', unit: 'pieces', purchasePriceInr: '240.00', purchaseDate: addDaysIso(today, -3), expirationDate: addDaysIso(today, 5), storageLocation: 'Countertop', notes: 'Seasonal Devgad mangoes' },
      { name: 'Coriander Leaves (Dhania)', category: 'Vegetables', quantity: '1.00', unit: 'bunches', purchasePriceInr: '20.00', purchaseDate: addDaysIso(today, -6), expirationDate: addDaysIso(today, -1), storageLocation: 'Refrigerator', notes: 'Inspect before garnishing' },
      { name: 'Red Onions', category: 'Vegetables', quantity: '2.00', unit: 'kg', purchasePriceInr: '90.00', purchaseDate: addDaysIso(today, -5), expirationDate: addDaysIso(today, 18), storageLocation: 'Vegetable Basket', notes: 'Nashik red onions' },
      { name: 'Potatoes (Aloo)', category: 'Vegetables', quantity: '1.50', unit: 'kg', purchasePriceInr: '52.00', purchaseDate: addDaysIso(today, -4), expirationDate: addDaysIso(today, 22), storageLocation: 'Vegetable Basket', notes: 'Store dry away from light' },
      { name: 'Sona Masoori Rice', category: 'Grains and Rice', quantity: '4.50', unit: 'kg', purchasePriceInr: '340.00', purchaseDate: addDaysIso(today, -12), expirationDate: addDaysIso(today, 180), storageLocation: 'Pantry Shelf', notes: 'Everyday steamed rice' },
      { name: 'Toor Dal (Arhar)', category: 'Pulses and Lentils', quantity: '1.00', unit: 'kg', purchasePriceInr: '185.00', purchaseDate: addDaysIso(today, -10), expirationDate: addDaysIso(today, 160), storageLocation: 'Pantry Shelf', notes: 'Unpolished yellow dal' },
      { name: 'Turmeric Powder (Haldi)', category: 'Spices', quantity: '200.00', unit: 'grams', purchasePriceInr: '75.00', purchaseDate: addDaysIso(today, -20), expirationDate: addDaysIso(today, 240), storageLocation: 'Spice Rack', notes: 'Erode heirloom turmeric' },
      { name: 'Masala Chai Tea Leaves', category: 'Beverages', quantity: '1.00', unit: 'packets', purchasePriceInr: '165.00', purchaseDate: addDaysIso(today, -15), expirationDate: addDaysIso(today, 120), storageLocation: 'Pantry Shelf', notes: 'Assam CTC blend' },
    ];

    const insertedItems = await db
      .insert(pantryItems)
      .values(samplePantry.map((item) => ({ ...item, userId })))
      .returning();

    const byName = (prefix: string) => insertedItems.find((i) => i.name.includes(prefix))?.id ?? null;

    // Seed 4 months of realistic household consumption & waste logs for trend charts
    const makeMonthDate = (monthsAgo: number, day: number) => {
      const d = new Date();
      d.setUTCMonth(d.getUTCMonth() - monthsAgo);
      d.setUTCDate(Math.min(day, 25));
      return d.toISOString().slice(0, 10);
    };

    const historicalLogs = [
      // 3 months ago
      { itemName: 'Sona Masoori Rice', category: 'Grains and Rice', recordType: 'consumed', quantity: '3.50', unit: 'kg', weightKgEquivalent: '3.500', estimatedValueInr: '265.00', reason: null, recordDate: makeMonthDate(3, 12), notes: 'Monthly family meals' },
      { itemName: 'Leafy Greens', category: 'Vegetables', recordType: 'wasted', quantity: '1.20', unit: 'kg', weightKgEquivalent: '1.200', estimatedValueInr: '140.00', reason: 'Spoiled / Moldy', recordDate: makeMonthDate(3, 18), notes: 'Wilted in lower crisper' },
      { itemName: 'Mixed Vegetables', category: 'Vegetables', recordType: 'consumed', quantity: '4.00', unit: 'kg', weightKgEquivalent: '4.000', estimatedValueInr: '290.00', reason: null, recordDate: makeMonthDate(3, 21), notes: 'Curries and sambar' },
      { itemName: 'Full Cream Milk', category: 'Dairy', recordType: 'wasted', quantity: '0.75', unit: 'litres', weightKgEquivalent: '0.750', estimatedValueInr: '52.00', reason: 'Expired before use', recordDate: makeMonthDate(3, 24), notes: 'Left open too long' },
      // 2 months ago
      { itemName: 'Toor Dal', category: 'Pulses and Lentils', recordType: 'consumed', quantity: '1.50', unit: 'kg', weightKgEquivalent: '1.500', estimatedValueInr: '275.00', reason: null, recordDate: makeMonthDate(2, 9), notes: 'Daily dal & rasam' },
      { itemName: 'Tomatoes', category: 'Vegetables', recordType: 'wasted', quantity: '0.90', unit: 'kg', weightKgEquivalent: '0.900', estimatedValueInr: '55.00', reason: 'Over-purchased', recordDate: makeMonthDate(2, 15), notes: 'Bought extra during market sale' },
      { itemName: 'Paneer & Curd', category: 'Dairy', recordType: 'consumed', quantity: '2.20', unit: 'kg', weightKgEquivalent: '2.200', estimatedValueInr: '340.00', reason: null, recordDate: makeMonthDate(2, 19), notes: 'Weekend dinners' },
      { itemName: 'Bananas', category: 'Fruits', recordType: 'wasted', quantity: '0.60', unit: 'kg', weightKgEquivalent: '0.600', estimatedValueInr: '48.00', reason: 'Spoiled / Moldy', recordDate: makeMonthDate(2, 23), notes: 'Overripe before weekend trip' },
      // 1 month ago
      { itemName: 'Mixed Indian Produce', category: 'Vegetables', recordType: 'consumed', quantity: '5.10', unit: 'kg', weightKgEquivalent: '5.100', estimatedValueInr: '380.00', reason: null, recordDate: makeMonthDate(1, 8), notes: 'Planned weekly menus' },
      { itemName: 'Coriander & Methi', category: 'Vegetables', recordType: 'wasted', quantity: '0.50', unit: 'kg', weightKgEquivalent: '0.500', estimatedValueInr: '42.00', reason: 'Forgot in fridge', recordDate: makeMonthDate(1, 14), notes: 'Pushed to back shelf' },
      { itemName: 'Basmati Rice & Dal', category: 'Grains and Rice', recordType: 'consumed', quantity: '3.20', unit: 'kg', weightKgEquivalent: '3.200', estimatedValueInr: '320.00', reason: null, recordDate: makeMonthDate(1, 20), notes: 'Pulao & khichdi nights' },
      { itemName: 'Milk', category: 'Dairy', recordType: 'wasted', quantity: '0.50', unit: 'litres', weightKgEquivalent: '0.500', estimatedValueInr: '34.00', reason: 'Expired before use', recordDate: makeMonthDate(1, 22), notes: 'Travel weekend' },
      // Current month (recent)
      { itemName: 'Sona Masoori Rice', category: 'Grains and Rice', recordType: 'consumed', quantity: '1.50', unit: 'kg', weightKgEquivalent: '1.500', estimatedValueInr: '115.00', reason: null, recordDate: addDaysIso(today, -6), notes: 'Lunch prep', pantryItemId: byName('Rice') },
      { itemName: 'Red Onions', category: 'Vegetables', recordType: 'consumed', quantity: '1.00', unit: 'kg', weightKgEquivalent: '1.000', estimatedValueInr: '45.00', reason: null, recordDate: addDaysIso(today, -4), notes: 'Daily gravies', pantryItemId: byName('Onions') },
      { itemName: 'Fresh Spinach (Palak)', category: 'Vegetables', recordType: 'consumed', quantity: '1.00', unit: 'bunches', weightKgEquivalent: '0.250', estimatedValueInr: '40.00', reason: null, recordDate: addDaysIso(today, -3), notes: 'Cooked Aloo Palak', pantryItemId: byName('Spinach') },
      { itemName: 'Full Cream Milk', category: 'Dairy', recordType: 'consumed', quantity: '2.00', unit: 'litres', weightKgEquivalent: '2.000', estimatedValueInr: '136.00', reason: null, recordDate: addDaysIso(today, -2), notes: 'Tea and breakfast', pantryItemId: byName('Milk') },
      { itemName: 'Ripe Tomatoes', category: 'Vegetables', recordType: 'consumed', quantity: '1.00', unit: 'kg', weightKgEquivalent: '1.000', estimatedValueInr: '55.00', reason: null, recordDate: addDaysIso(today, -1), notes: 'Andhra Tomato Dal', pantryItemId: byName('Tomatoes') },
      { itemName: 'Toor Dal (Arhar)', category: 'Pulses and Lentils', recordType: 'consumed', quantity: '0.50', unit: 'kg', weightKgEquivalent: '0.500', estimatedValueInr: '95.00', reason: null, recordDate: addDaysIso(today, -1), notes: 'Family dinner', pantryItemId: byName('Toor Dal') },
      { itemName: 'Coriander Leaves', category: 'Vegetables', recordType: 'wasted', quantity: '0.25', unit: 'kg', weightKgEquivalent: '0.250', estimatedValueInr: '20.00', reason: 'Spoiled / Moldy', recordDate: addDaysIso(today, -1), notes: 'Part of older bunch' },
    ];

    await db.insert(consumptionRecords).values(
      historicalLogs.map((log) => ({
        userId,
        pantryItemId: log.pantryItemId ?? null,
        itemName: log.itemName,
        category: log.category,
        recordType: log.recordType,
        quantity: log.quantity,
        unit: log.unit,
        weightKgEquivalent: log.weightKgEquivalent,
        estimatedValueInr: log.estimatedValueInr,
        reason: log.reason,
        recordDate: log.recordDate,
        notes: log.notes,
      })),
    );

    // Seed active shopping list
    const [list] = await db
      .insert(shoppingLists)
      .values({ userId, name: 'Weekly Indian Kitchen List', status: 'active' })
      .returning();

    await db.insert(shoppingListItems).values([
      {
        shoppingListId: list.id,
        userId,
        itemName: 'Green Chillies',
        category: 'Vegetables',
        quantity: '200.00',
        unit: 'grams',
        estimatedPriceInr: '25.00',
        isPurchased: false,
        alreadyInPantry: false,
        source: 'manual',
        reason: 'Low staple stock for daily tempering',
      },
      {
        shoppingListId: list.id,
        userId,
        itemName: 'Ginger & Garlic',
        category: 'Vegetables',
        quantity: '250.00',
        unit: 'grams',
        estimatedPriceInr: '65.00',
        isPurchased: false,
        alreadyInPantry: false,
        source: 'ai_suggested',
        reason: 'Frequently used with tomatoes and dal',
      },
      {
        shoppingListId: list.id,
        userId,
        itemName: 'Mustard Seeds (Rai)',
        category: 'Spices',
        quantity: '100.00',
        unit: 'grams',
        estimatedPriceInr: '35.00',
        isPurchased: true,
        alreadyInPantry: false,
        source: 'manual',
        reason: 'South Indian tadka essential',
      },
      {
        shoppingListId: list.id,
        userId,
        itemName: 'Cow Ghee',
        category: 'Dairy',
        quantity: '500.00',
        unit: 'ml',
        estimatedPriceInr: '320.00',
        isPurchased: true,
        alreadyInPantry: false,
        source: 'ai_suggested',
        reason: 'Monthly household replenishment',
      },
      {
        shoppingListId: list.id,
        userId,
        itemName: 'Fresh Curry Leaves',
        category: 'Vegetables',
        quantity: '2.00',
        unit: 'bunches',
        estimatedPriceInr: '20.00',
        isPurchased: true,
        alreadyInPantry: false,
        source: 'recipe',
        reason: 'Needed for Andhra Tomato Dal',
      },
    ]);

    // Seed 2 starter saved recipes
    const [r1] = await db
      .insert(recipes)
      .values({
        userId,
        title: 'Quick Palak Paneer with Jeera Rice',
        cuisine: 'North Indian',
        description: 'Creamy emerald spinach curry paired with soft paneer cubes and aromatic cumin rice.',
        prepTimeMinutes: 30,
        servings: 4,
        estimatedCostInr: '185.00',
        dietaryType: 'Vegetarian',
        expiringIngredientsUsed: ['Fresh Spinach (Palak)', 'Fresh Paneer', 'Ripe Tomatoes'],
        expiringBenefitSummary: 'Rescues your spinach, paneer, and ripe tomatoes due in 1–2 days.',
        instructions: [
          'Blanch spinach for 2 minutes, shock in cold water, and blend into a smooth puree.',
          'Lightly sear paneer cubes until golden edges form; reserve.',
          'Sauté onions, ginger-garlic, and chopped tomatoes with turmeric and coriander powder.',
          'Simmer spinach puree for 5 minutes, gently fold in paneer, and finish with a spoon of curd.',
          'Serve warm beside steamed Sona Masoori rice tempered with cumin seeds.',
        ],
        source: 'rule_based',
        isSaved: true,
        imageUrl: '/src/assets/images/recipe_palak_paneer_1797673056779.jpg',
      })
      .returning();

    await db.insert(recipeIngredients).values([
      { recipeId: r1.id, pantryItemId: byName('Spinach'), name: 'Fresh Spinach (Palak)', quantity: '1', unit: 'bunch', isAvailable: true, substitute: 'Methi leaves' },
      { recipeId: r1.id, pantryItemId: byName('Paneer'), name: 'Fresh Paneer', quantity: '250', unit: 'grams', isAvailable: true, substitute: 'Tofu' },
      { recipeId: r1.id, pantryItemId: byName('Tomatoes'), name: 'Ripe Tomatoes', quantity: '2', unit: 'pieces', isAvailable: true, substitute: 'Tomato puree' },
      { recipeId: r1.id, pantryItemId: byName('Rice'), name: 'Sona Masoori Rice', quantity: '250', unit: 'grams', isAvailable: true, substitute: 'Basmati rice' },
    ]);

    const [r2] = await db
      .insert(recipes)
      .values({
        userId,
        title: 'Andhra Tomato Dal (Pappu)',
        cuisine: 'Andhra',
        description: 'Comforting tangy yellow toor dal cooked with ripe tomatoes and sizzling garlic-curry leaf tempering.',
        prepTimeMinutes: 25,
        servings: 4,
        estimatedCostInr: '80.00',
        dietaryType: 'Vegetarian',
        expiringIngredientsUsed: ['Ripe Tomatoes'],
        expiringBenefitSummary: 'Uses 3 ripe tomatoes before they soften further.',
        instructions: [
          'Rinse toor dal and pressure cook with tomatoes, sliced onion, turmeric, and green chilli for 3–4 whistles.',
          'Mash lightly, add salt, and adjust thickness with hot water.',
          'Prepare tadka in warm ghee with mustard seeds, cumin, garlic, red chilli, and curry leaves.',
          'Pour tempering into hot dal and serve with steamed rice.',
        ],
        source: 'rule_based',
        isSaved: true,
        imageUrl: '/src/assets/images/recipe_dal_tadka_1797673058259.jpg',
      })
      .returning();

    await db.insert(recipeIngredients).values([
      { recipeId: r2.id, pantryItemId: byName('Toor Dal'), name: 'Toor Dal', quantity: '200', unit: 'grams', isAvailable: true, substitute: 'Moong dal' },
      { recipeId: r2.id, pantryItemId: byName('Tomatoes'), name: 'Ripe Tomatoes', quantity: '3', unit: 'pieces', isAvailable: true, substitute: 'Tamarind pulp' },
      { recipeId: r2.id, pantryItemId: byName('Onions'), name: 'Red Onions', quantity: '1', unit: 'piece', isAvailable: true, substitute: 'Shallots' },
      { recipeId: r2.id, pantryItemId: null, name: 'Fresh Curry Leaves', quantity: '1', unit: 'sprig', isAvailable: false, substitute: 'Coriander leaves' },
    ]);

    await db
      .update(users)
      .set({ hasSeededSampleData: true, updatedAt: new Date() })
      .where(eq(users.id, userId));

    await syncExpirationNotifications(userId, user.expiryAlertDays);
  } catch (error) {
    console.error('Failed to seed starter household data:', error);
    // Keep non-fatal if already seeded or transient conflict
  }
}
