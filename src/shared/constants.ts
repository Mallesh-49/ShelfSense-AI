export const PANTRY_CATEGORIES = [
  'Vegetables',
  'Fruits',
  'Dairy',
  'Grains and Rice',
  'Pulses and Lentils',
  'Spices',
  'Snacks',
  'Meat and Seafood',
  'Beverages',
  'Other',
] as const;

export type PantryCategory = (typeof PANTRY_CATEGORIES)[number];

export const PANTRY_UNITS = ['kg', 'grams', 'litres', 'ml', 'pieces', 'packets', 'bunches'] as const;
export type PantryUnit = (typeof PANTRY_UNITS)[number];

export const STORAGE_LOCATIONS = [
  'Refrigerator',
  'Freezer',
  'Pantry Shelf',
  'Spice Rack',
  'Vegetable Basket',
  'Countertop',
] as const;

export const INDIAN_CUISINES = [
  'South Indian',
  'North Indian',
  'Andhra',
  'Telangana',
  'Tamil',
  'Kerala',
  'Bengali',
] as const;

export const DIETARY_PREFERENCES = [
  'Vegetarian',
  'Eggetarian',
  'Non-Vegetarian',
  'Vegan',
  'Jain Vegetarian',
] as const;

export const WASTE_REASONS = [
  'Expired before use',
  'Spoiled / Moldy',
  'Over-purchased',
  'Forgot in fridge',
  'Cooked too much',
  'Quality issue',
  'Other',
] as const;

export type ExpirationStatus = 'fresh' | 'expiring_soon' | 'urgent' | 'expired';

export interface PantryItemDTO {
  id: number;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  purchasePriceInr: number;
  purchaseDate: string;
  expirationDate: string;
  storageLocation: string;
  notes: string | null;
  daysRemaining: number;
  status: ExpirationStatus;
  createdAt: string;
  updatedAt: string;
  addedByName?: string | null;
}

export interface RecipeIngredientDTO {
  id?: number;
  name: string;
  quantity: string;
  unit: string;
  isAvailable: boolean;
  substitute?: string | null;
  pantryItemId?: number | null;
}

export interface RecipeDTO {
  id: number;
  title: string;
  cuisine: string;
  description: string;
  prepTimeMinutes: number;
  servings: number;
  estimatedCostInr: number;
  dietaryType: string;
  expiringIngredientsUsed: string[];
  expiringBenefitSummary: string;
  instructions: string[];
  source: 'ai' | 'rule_based';
  isSaved: boolean;
  imageUrl: string | null;
  ingredients: RecipeIngredientDTO[];
  createdAt: string;
}

export interface UserProfileDTO {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  preferredCuisine: string;
  dietaryPreference: string;
  householdSize: number;
  monthlyBudgetInr: number;
  monthlyWasteGoalKg: number;
  emailNotifications: boolean;
  expiryAlertDays: number;
  householdId?: number | null;
  householdRole?: 'OWNER' | 'MEMBER';
  householdName?: string;
}

export interface HouseholdMemberDTO {
  id: number;
  displayName: string;
  email: string;
  role: 'OWNER' | 'MEMBER';
  joinedAt: string;
}

export interface HouseholdInviteDTO {
  id: number;
  email: string;
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: string;
  householdId?: number;
  householdName?: string;
  invitedByName?: string;
}

export interface HouseholdDTO {
  id: number;
  name: string;
  inviteCode: string | null;
  isOwner: boolean;
  members: HouseholdMemberDTO[];
  pendingInvites: HouseholdInviteDTO[];
}
