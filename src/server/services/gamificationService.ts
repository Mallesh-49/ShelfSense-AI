import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  achievements,
  consumptionRecords,
  pantryItems,
  recipes,
  shoppingListItems,
  userAchievements,
} from '../../db/schema.ts';
import { addDaysIso, getTodayIso, safeNumber } from './pantryHelpers.ts';

export const DEFAULT_ACHIEVEMENTS = [
  {
    code: 'waste_warrior',
    title: 'Waste Warrior',
    description: 'Log at least 5 consumed items with a waste rate under 15%.',
    iconKey: 'shield',
    category: 'Waste Reduction',
    threshold: '5.00',
    unit: 'consumed items',
  },
  {
    code: 'smart_shopper',
    title: 'Smart Shopper',
    description: 'Complete 3 or more items from your Smart Shopping List.',
    iconKey: 'bag',
    category: 'Planning',
    threshold: '3.00',
    unit: 'purchased items',
  },
  {
    code: 'zero_waste_week',
    title: 'Zero Waste Week',
    description: 'Record no food waste across the last 7 days while consuming food.',
    iconKey: 'leaf',
    category: 'Consistency',
    threshold: '7.00',
    unit: 'clean days',
  },
  {
    code: 'expiry_hero',
    title: 'Expiry Saver',
    description: 'Save at least ₹500 worth of groceries by logging them as consumed.',
    iconKey: 'sparkles',
    category: 'Savings',
    threshold: '500.00',
    unit: 'INR saved',
  },
  {
    code: 'pantry_organizer',
    title: 'Kitchen Curator',
    description: 'Maintain 10 or more active grocery items with expiration dates tracked.',
    iconKey: 'package',
    category: 'Inventory',
    threshold: '10.00',
    unit: 'items tracked',
  },
  {
    code: 'indian_chef',
    title: 'Home Chef',
    description: 'Generate or save 2 regional Indian recipes to rescue pantry ingredients.',
    iconKey: 'chef',
    category: 'Cooking',
    threshold: '2.00',
    unit: 'recipes saved',
  },
] as const;

export async function ensureAchievementsCatalog() {
  try {
    for (const def of DEFAULT_ACHIEVEMENTS) {
      await db
        .insert(achievements)
        .values({ ...def })
        .onConflictDoNothing({ target: achievements.code });
    }
  } catch (error) {
    console.error('Failed to seed achievements catalog:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function evaluateAndGetAchievements(userId: number) {
  try {
    await ensureAchievementsCatalog();

    const [catalog, existingUnlocks, items, records, userRecipes, boughtItems] = await Promise.all([
      db.select().from(achievements),
      db.select().from(userAchievements).where(eq(userAchievements.userId, userId)),
      db.select().from(pantryItems).where(eq(pantryItems.userId, userId)),
      db.select().from(consumptionRecords).where(eq(consumptionRecords.userId, userId)),
      db.select().from(recipes).where(eq(recipes.userId, userId)),
      db.select().from(shoppingListItems).where(eq(shoppingListItems.userId, userId)),
    ]);

    const consumedRecords = records.filter((r) => r.recordType === 'consumed');
    const wastedRecords = records.filter((r) => r.recordType === 'wasted');
    const totalConsumedKg = consumedRecords.reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);
    const totalWastedKg = wastedRecords.reduce((acc, r) => acc + safeNumber(r.weightKgEquivalent), 0);
    const totalTrackedKg = totalConsumedKg + totalWastedKg;
    const wasteRate = totalTrackedKg > 0 ? (totalWastedKg / totalTrackedKg) * 100 : 0;
    const moneySaved = consumedRecords.reduce((acc, r) => acc + safeNumber(r.estimatedValueInr), 0);

    const sevenDaysAgo = addDaysIso(getTodayIso(), -7);
    const recentWasted = wastedRecords.filter((r) => r.recordDate >= sevenDaysAgo);
    const recentConsumed = consumedRecords.filter((r) => r.recordDate >= sevenDaysAgo);
    const zeroWasteWeekMet = recentConsumed.length > 0 && recentWasted.length === 0;
    const purchasedCount = boughtItems.filter((i) => i.isPurchased).length;

    const progressMap: Record<string, { current: number; met: boolean }> = {
      waste_warrior: {
        current: consumedRecords.length,
        met: consumedRecords.length >= 5 && wasteRate < 15,
      },
      smart_shopper: {
        current: purchasedCount,
        met: purchasedCount >= 3,
      },
      zero_waste_week: {
        current: zeroWasteWeekMet ? 7 : Math.max(0, 7 - recentWasted.length * 2),
        met: zeroWasteWeekMet,
      },
      expiry_hero: {
        current: Math.round(moneySaved),
        met: moneySaved >= 500,
      },
      pantry_organizer: {
        current: items.length,
        met: items.length >= 10,
      },
      indian_chef: {
        current: userRecipes.length,
        met: userRecipes.length >= 2,
      },
    };

    const unlockedById = new Map<number, Date>();
    for (const u of existingUnlocks) {
      unlockedById.set(u.achievementId, u.unlockedAt);
    }

    for (const badge of catalog) {
      const evalResult = progressMap[badge.code];
      if (evalResult?.met && !unlockedById.has(badge.id)) {
        const inserted = await db
          .insert(userAchievements)
          .values({ userId, achievementId: badge.id })
          .onConflictDoNothing({
            target: [userAchievements.userId, userAchievements.achievementId],
          })
          .returning();
        if (inserted[0]) {
          unlockedById.set(badge.id, inserted[0].unlockedAt);
        }
      }
    }

    // Sustainability score grounded strictly in real consumption/waste/inventory metrics (0-100)
    const efficiencyScore = totalTrackedKg > 0 ? Math.max(0, Math.round((1 - wasteRate / 100) * 60)) : 35;
    const trackingScore = Math.min(20, items.length * 2);
    const badgeScore = Math.min(20, unlockedById.size * 4);
    const sustainabilityScore = Math.min(100, efficiencyScore + trackingScore + badgeScore);

    return {
      sustainabilityScore,
      wasteRatePct: Number(wasteRate.toFixed(1)),
      unlockedCount: unlockedById.size,
      totalBadges: catalog.length,
      badges: catalog.map((badge) => {
        const threshold = safeNumber(badge.threshold, 1);
        const evalResult = progressMap[badge.code] ?? { current: 0, met: false };
        const unlockedAt = unlockedById.get(badge.id);
        return {
          id: badge.id,
          code: badge.code,
          title: badge.title,
          description: badge.description,
          iconKey: badge.iconKey,
          category: badge.category,
          threshold,
          current: evalResult.current,
          unit: badge.unit,
          progressPct: Math.min(100, Math.round((evalResult.current / Math.max(1, threshold)) * 100)),
          unlocked: Boolean(unlockedAt),
          unlockedAt: unlockedAt ? unlockedAt.toISOString() : null,
        };
      }),
    };
  } catch (error) {
    console.error('Failed to evaluate achievements:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
