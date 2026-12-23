import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const households = pgTable('households', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().default('My Household'),
  inviteCode: text('invite_code').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default('Household Member'),
    role: text('role').notNull().default('USER'),
    householdId: integer('household_id').references(() => households.id, { onDelete: 'set null' }),
    householdRole: text('household_role').notNull().default('OWNER'), // 'OWNER' | 'MEMBER'
    preferredCuisine: text('preferred_cuisine').notNull().default('South Indian'),
    dietaryPreference: text('dietary_preference').notNull().default('Vegetarian'),
    householdSize: integer('household_size').notNull().default(4),
    monthlyBudgetInr: numeric('monthly_budget_inr', { precision: 10, scale: 2 }).notNull().default('12000.00'),
    monthlyWasteGoalKg: numeric('monthly_waste_goal_kg', { precision: 8, scale: 2 }).notNull().default('2.00'),
    emailNotifications: boolean('email_notifications').notNull().default(true),
    expiryAlertDays: integer('expiry_alert_days').notNull().default(5),
    hasSeededSampleData: boolean('has_seeded_sample_data').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_household_idx').on(table.householdId)],
);

export const householdInvites = pgTable(
  'household_invites',
  {
    id: serial('id').primaryKey(),
    householdId: integer('household_id')
      .references(() => households.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull(),
    invitedByUserId: integer('invited_by_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'revoked'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('household_invites_household_email_unique').on(table.householdId, table.email),
    index('household_invites_email_idx').on(table.email),
  ],
);

export const pantryItems = pgTable(
  'pantry_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: integer('household_id').references(() => households.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull(),
    unit: text('unit').notNull(),
    purchasePriceInr: numeric('purchase_price_inr', { precision: 10, scale: 2 }).notNull().default('0.00'),
    purchaseDate: text('purchase_date').notNull(), // YYYY-MM-DD
    expirationDate: text('expiration_date').notNull(), // YYYY-MM-DD
    storageLocation: text('storage_location').notNull().default('Refrigerator'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('pantry_items_user_idx').on(table.userId),
    index('pantry_items_household_idx').on(table.householdId),
    index('pantry_items_expiry_idx').on(table.userId, table.expirationDate),
    index('pantry_items_category_idx').on(table.userId, table.category),
  ],
);

export const recipes = pgTable(
  'recipes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: integer('household_id').references(() => households.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    cuisine: text('cuisine').notNull(),
    description: text('description').notNull(),
    prepTimeMinutes: integer('prep_time_minutes').notNull(),
    servings: integer('servings').notNull().default(4),
    estimatedCostInr: numeric('estimated_cost_inr', { precision: 10, scale: 2 }).notNull().default('0.00'),
    dietaryType: text('dietary_type').notNull().default('Vegetarian'),
    expiringIngredientsUsed: jsonb('expiring_ingredients_used').$type<string[]>().notNull().default([]),
    expiringBenefitSummary: text('expiring_benefit_summary').notNull().default(''),
    instructions: jsonb('instructions').$type<string[]>().notNull().default([]),
    source: text('source').notNull().default('ai'), // 'ai' | 'rule_based'
    isSaved: boolean('is_saved').notNull().default(true),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('recipes_user_idx').on(table.userId),
    index('recipes_household_idx').on(table.householdId),
  ],
);

export const recipeIngredients = pgTable(
  'recipe_ingredients',
  {
    id: serial('id').primaryKey(),
    recipeId: integer('recipe_id')
      .references(() => recipes.id, { onDelete: 'cascade' })
      .notNull(),
    pantryItemId: integer('pantry_item_id').references(() => pantryItems.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    quantity: text('quantity').notNull(),
    unit: text('unit').notNull().default(''),
    isAvailable: boolean('is_available').notNull().default(false),
    substitute: text('substitute'),
  },
  (table) => [index('recipe_ingredients_recipe_idx').on(table.recipeId)],
);

export const consumptionRecords = pgTable(
  'consumption_records',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: integer('household_id').references(() => households.id, { onDelete: 'set null' }),
    pantryItemId: integer('pantry_item_id').references(() => pantryItems.id, { onDelete: 'set null' }),
    itemName: text('item_name').notNull(),
    category: text('category').notNull(),
    recordType: text('record_type').notNull(), // 'consumed' | 'wasted'
    quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull(),
    unit: text('unit').notNull(),
    weightKgEquivalent: numeric('weight_kg_equivalent', { precision: 10, scale: 3 }).notNull().default('0.000'),
    estimatedValueInr: numeric('estimated_value_inr', { precision: 10, scale: 2 }).notNull().default('0.00'),
    reason: text('reason'),
    recordDate: text('record_date').notNull(), // YYYY-MM-DD
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('consumption_user_date_idx').on(table.userId, table.recordDate),
    index('consumption_household_date_idx').on(table.householdId, table.recordDate),
    index('consumption_user_type_idx').on(table.userId, table.recordType),
  ],
);

export const shoppingLists = pgTable(
  'shopping_lists',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: integer('household_id').references(() => households.id, { onDelete: 'set null' }),
    name: text('name').notNull().default('Weekly Household List'),
    status: text('status').notNull().default('active'), // 'active' | 'completed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('shopping_lists_user_idx').on(table.userId),
    index('shopping_lists_household_idx').on(table.householdId),
  ],
);

export const shoppingListItems = pgTable(
  'shopping_list_items',
  {
    id: serial('id').primaryKey(),
    shoppingListId: integer('shopping_list_id')
      .references(() => shoppingLists.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    householdId: integer('household_id').references(() => households.id, { onDelete: 'set null' }),
    itemName: text('item_name').notNull(),
    category: text('category').notNull().default('Other'),
    quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull().default('1.00'),
    unit: text('unit').notNull().default('packets'),
    estimatedPriceInr: numeric('estimated_price_inr', { precision: 10, scale: 2 }).notNull().default('0.00'),
    isPurchased: boolean('is_purchased').notNull().default(false),
    alreadyInPantry: boolean('already_in_pantry').notNull().default(false),
    source: text('source').notNull().default('manual'), // 'manual' | 'recipe' | 'ai_suggested'
    reason: text('reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('shopping_list_items_list_idx').on(table.shoppingListId),
    index('shopping_list_items_household_idx').on(table.householdId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    pantryItemId: integer('pantry_item_id').references(() => pantryItems.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    severity: text('severity').notNull().default('warning'), // 'info' | 'warning' | 'urgent' | 'expired'
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('notifications_user_event_unique').on(table.userId, table.eventKey),
    index('notifications_user_read_idx').on(table.userId, table.isRead),
  ],
);

export const achievements = pgTable('achievements', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  iconKey: text('icon_key').notNull(),
  category: text('category').notNull(),
  threshold: numeric('threshold', { precision: 10, scale: 2 }).notNull(),
  unit: text('unit').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userAchievements = pgTable(
  'user_achievements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    achievementId: integer('achievement_id')
      .references(() => achievements.id, { onDelete: 'cascade' })
      .notNull(),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_achievements_unique').on(table.userId, table.achievementId)],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('push_subscriptions_user_idx').on(table.userId)],
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  pantryItems: many(pantryItems),
  recipes: many(recipes),
  consumptionRecords: many(consumptionRecords),
  shoppingLists: many(shoppingLists),
  notifications: many(notifications),
  userAchievements: many(userAchievements),
}));

export const pantryItemsRelations = relations(pantryItems, ({ one }) => ({
  owner: one(users, {
    fields: [pantryItems.userId],
    references: [users.id],
  }),
}));

export const recipesRelations = relations(recipes, ({ one, many }) => ({
  owner: one(users, {
    fields: [recipes.userId],
    references: [users.id],
  }),
  ingredients: many(recipeIngredients),
}));

export const recipeIngredientsRelations = relations(recipeIngredients, ({ one }) => ({
  recipe: one(recipes, {
    fields: [recipeIngredients.recipeId],
    references: [recipes.id],
  }),
}));

export const shoppingListsRelations = relations(shoppingLists, ({ one, many }) => ({
  owner: one(users, {
    fields: [shoppingLists.userId],
    references: [users.id],
  }),
  items: many(shoppingListItems),
}));

export const shoppingListItemsRelations = relations(shoppingListItems, ({ one }) => ({
  list: one(shoppingLists, {
    fields: [shoppingListItems.shoppingListId],
    references: [shoppingLists.id],
  }),
}));

export const userAchievementsRelations = relations(userAchievements, ({ one }) => ({
  user: one(users, {
    fields: [userAchievements.userId],
    references: [users.id],
  }),
  achievement: one(achievements, {
    fields: [userAchievements.achievementId],
    references: [achievements.id],
  }),
}));
