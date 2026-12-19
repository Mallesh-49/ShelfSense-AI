import type { RecipeIngredientDTO } from '../../shared/constants.ts';

interface RuleRecipeTemplate {
  title: string;
  cuisine: string;
  description: string;
  prepTimeMinutes: number;
  servings: number;
  estimatedCostInr: number;
  dietaryType: string;
  imageUrl: string | null;
  requiredIngredients: Array<{
    keywords: string[];
    name: string;
    quantity: string;
    unit: string;
    substitute?: string;
  }>;
  instructions: string[];
}

const IMAGE_PALAK = '/src/assets/images/recipe_palak_paneer_1797673056779.jpg';
const IMAGE_PULAO = '/src/assets/images/recipe_veg_pulao_1797673057809.jpg';
const IMAGE_DAL = '/src/assets/images/recipe_dal_tadka_1797673058259.jpg';

const TEMPLATES: RuleRecipeTemplate[] = [
  {
    title: 'Aloo Palak (Spinach & Potato Curry)',
    cuisine: 'North Indian',
    description:
      'Comforting iron-rich spinach and golden potatoes tempered with cumin, garlic, and warm everyday spices.',
    prepTimeMinutes: 25,
    servings: 4,
    estimatedCostInr: 95,
    dietaryType: 'Vegetarian',
    imageUrl: IMAGE_PALAK,
    requiredIngredients: [
      { keywords: ['spinach', 'palak'], name: 'Spinach (Palak)', quantity: '1', unit: 'bunch', substitute: 'Methi leaves or mustard greens' },
      { keywords: ['potato', 'aloo'], name: 'Potatoes', quantity: '3', unit: 'pieces', substitute: 'Sweet potato or paneer cubes' },
      { keywords: ['onion'], name: 'Onions', quantity: '1', unit: 'piece', substitute: 'Shallots' },
      { keywords: ['tomato'], name: 'Tomatoes', quantity: '2', unit: 'pieces', substitute: '1 tbsp tomato puree or curd' },
      { keywords: ['turmeric', 'haldi'], name: 'Turmeric Powder', quantity: '0.5', unit: 'tsp', substitute: 'Standard spice box' },
    ],
    instructions: [
      'Wash and chop spinach leaves finely. Peel and cube potatoes into bite-sized pieces.',
      'Heat 2 tbsp oil in a kadai, crackle cumin seeds, and sauté sliced onions until golden.',
      'Add chopped tomatoes, turmeric, chilli powder, and salt. Cook until soft and aromatic.',
      'Add potato cubes, cover with a splash of water, and cook for 8–10 minutes until nearly tender.',
      'Fold in the chopped spinach, cover for 4 minutes until wilted and glossy, finish with garam masala, and serve hot with rice or chapati.',
    ],
  },
  {
    title: 'Quick Palak Paneer with Jeera Rice',
    cuisine: 'North Indian',
    description:
      'Silky blended spinach gravy simmered with soft paneer cubes and lightly spiced cumin basmati rice.',
    prepTimeMinutes: 30,
    servings: 4,
    estimatedCostInr: 185,
    dietaryType: 'Vegetarian',
    imageUrl: IMAGE_PALAK,
    requiredIngredients: [
      { keywords: ['spinach', 'palak'], name: 'Spinach (Palak)', quantity: '1', unit: 'bunch', substitute: 'Amaranth leaves' },
      { keywords: ['paneer'], name: 'Paneer', quantity: '200', unit: 'grams', substitute: 'Tofu or boiled chickpeas' },
      { keywords: ['onion'], name: 'Onion', quantity: '1', unit: 'piece', substitute: 'Spring onion whites' },
      { keywords: ['tomato'], name: 'Tomato', quantity: '1', unit: 'piece', substitute: '2 tbsp curd' },
      { keywords: ['rice', 'basmati'], name: 'Basmati Rice', quantity: '200', unit: 'grams', substitute: 'Sona Masoori rice' },
    ],
    instructions: [
      'Blanch spinach in boiling water for 2 minutes, cool immediately, and blend into a smooth emerald puree.',
      'Lightly sauté cubed paneer until pale golden and set aside.',
      'Cook finely chopped onions and tomatoes with ginger-garlic paste, turmeric, and coriander powder.',
      'Pour in the spinach puree, simmer gently for 5 minutes, add paneer cubes and a spoon of curd or fresh cream.',
      'Serve alongside steamed basmati rice tempered with ghee and roasted cumin seeds.',
    ],
  },
  {
    title: 'One-Pot Vegetable Pulao',
    cuisine: 'South Indian',
    description:
      'Fragrant basmati rice cooked with caramelized onions, juicy tomatoes, tender potatoes, and whole Indian spices.',
    prepTimeMinutes: 25,
    servings: 4,
    estimatedCostInr: 110,
    dietaryType: 'Vegetarian',
    imageUrl: IMAGE_PULAO,
    requiredIngredients: [
      { keywords: ['rice', 'basmati', 'sona'], name: 'Rice', quantity: '300', unit: 'grams', substitute: 'Brown rice or quinoa' },
      { keywords: ['onion'], name: 'Onions', quantity: '2', unit: 'pieces', substitute: 'Shallots' },
      { keywords: ['tomato'], name: 'Tomatoes', quantity: '2', unit: 'pieces', substitute: 'Lemon juice + extra curd' },
      { keywords: ['potato', 'aloo'], name: 'Potatoes', quantity: '2', unit: 'pieces', substitute: 'Carrots or beans' },
      { keywords: ['curd', 'yogurt', 'dahi'], name: 'Curd (for raita)', quantity: '150', unit: 'grams', substitute: 'Skip or use buttermilk' },
    ],
    instructions: [
      'Rinse and soak rice for 15 minutes, then drain well.',
      'In a pressure cooker, heat ghee or oil with bay leaf, cloves, cardamom, and cumin seeds.',
      'Sauté sliced onions until translucent, then stir in chopped tomatoes, potatoes, turmeric, and salt.',
      'Add soaked rice and double the volume of water. Pressure cook for 1 whistle on medium heat.',
      'Let steam release naturally, fluff gently with a fork, garnish with coriander, and serve with curd raita.',
    ],
  },
  {
    title: 'Andhra Tomato Dal (Pappu)',
    cuisine: 'Andhra',
    description:
      'Classic tangy yellow toor dal simmered with ripe tomatoes and finished with a sizzling garlic-curry leaf tadka.',
    prepTimeMinutes: 25,
    servings: 4,
    estimatedCostInr: 80,
    dietaryType: 'Vegetarian',
    imageUrl: IMAGE_DAL,
    requiredIngredients: [
      { keywords: ['dal', 'lentil', 'toor', 'moong'], name: 'Toor Dal', quantity: '200', unit: 'grams', substitute: 'Moong dal or masoor dal' },
      { keywords: ['tomato'], name: 'Tomatoes', quantity: '3', unit: 'pieces', substitute: 'Tamarind pulp' },
      { keywords: ['onion'], name: 'Onion', quantity: '1', unit: 'piece', substitute: 'Shallots' },
      { keywords: ['turmeric', 'haldi'], name: 'Turmeric Powder', quantity: '0.5', unit: 'tsp', substitute: 'Standard pantry spice' },
      { keywords: ['rice'], name: 'Steamed Rice', quantity: '200', unit: 'grams', substitute: 'Chapati or millet rice' },
    ],
    instructions: [
      'Rinse toor dal thoroughly and place in a pressure cooker with chopped tomatoes, sliced onion, turmeric, and green chilli.',
      'Add 3 cups water and pressure cook for 3–4 whistles until soft and creamy.',
      'Mash lightly with a ladle and adjust salt and consistency with hot water; simmer 3 minutes.',
      'In a small tadka pan, heat ghee, crackle mustard seeds, cumin, crushed garlic, dried red chilli, and curry leaves.',
      'Pour sizzling tadka over the dal and serve immediately with warm rice and a drizzle of ghee.',
    ],
  },
  {
    title: 'Aloo Tomato Rassa (Everyday Potato Curry)',
    cuisine: 'Telangana',
    description:
      'Budget-friendly homestyle curry of soft potatoes in a spiced tomato-onion broth ready in 20 minutes.',
    prepTimeMinutes: 20,
    servings: 4,
    estimatedCostInr: 70,
    dietaryType: 'Vegetarian',
    imageUrl: IMAGE_DAL,
    requiredIngredients: [
      { keywords: ['potato', 'aloo'], name: 'Potatoes', quantity: '4', unit: 'pieces', substitute: 'Boiled eggs or chickpeas' },
      { keywords: ['tomato'], name: 'Tomatoes', quantity: '3', unit: 'pieces', substitute: 'Tomato puree + lemon' },
      { keywords: ['onion'], name: 'Onions', quantity: '2', unit: 'pieces', substitute: 'Spring onion' },
      { keywords: ['coriander', 'dhania'], name: 'Coriander Leaves', quantity: '0.25', unit: 'bunch', substitute: 'Kasuri methi' },
    ],
    instructions: [
      'Boil or pressure-cook potatoes, peel, and break roughly into chunks for a naturally thick gravy.',
      'Heat oil, add cumin and mustard seeds, then sauté finely chopped onions until browned.',
      'Stir in chopped tomatoes, turmeric, red chilli powder, coriander powder, and salt; cook until oil separates.',
      'Add potato chunks and 1.5 cups warm water; simmer 7 minutes until flavors meld.',
      'Finish with fresh coriander leaves and serve with steamed rice or hot phulkas.',
    ],
  },
  {
    title: 'Tempered Curd Rice (Daddojanam)',
    cuisine: 'Tamil',
    description:
      'Cooling South Indian comfort bowl combining soft mashed rice with fresh curd, ginger, and aromatic tempering.',
    prepTimeMinutes: 15,
    servings: 3,
    estimatedCostInr: 65,
    dietaryType: 'Vegetarian',
    imageUrl: IMAGE_PULAO,
    requiredIngredients: [
      { keywords: ['curd', 'yogurt', 'dahi'], name: 'Curd', quantity: '250', unit: 'grams', substitute: 'Thick buttermilk + splash of milk' },
      { keywords: ['rice'], name: 'Cooked Rice', quantity: '250', unit: 'grams', substitute: 'Cooked millets or flattened rice (poha)' },
      { keywords: ['milk'], name: 'Milk', quantity: '100', unit: 'ml', substitute: 'Warm water' },
      { keywords: ['coriander'], name: 'Coriander Leaves', quantity: '2', unit: 'tbsp', substitute: 'Mint leaves' },
    ],
    instructions: [
      'Mash warm cooked rice gently with milk so it stays creamy even after cooling.',
      'Once lukewarm, fold in whisked curd and salt until smooth and luscious.',
      'Temper mustard seeds, chana dal, cumin, grated ginger, green chilli, and curry leaves in warm oil.',
      'Pour the tempering over the curd rice, garnish with fresh coriander, and serve chilled or at room temperature.',
    ],
  },
  {
    title: 'Mango Banana Lassi Bowl',
    cuisine: 'North Indian',
    description:
      'Naturally sweet, no-waste breakfast smoothie that rescues ripe bananas and mangoes using household curd and milk.',
    prepTimeMinutes: 5,
    servings: 2,
    estimatedCostInr: 75,
    dietaryType: 'Vegetarian',
    imageUrl: null,
    requiredIngredients: [
      { keywords: ['mango'], name: 'Ripe Mango', quantity: '1', unit: 'piece', substitute: 'Extra ripe banana' },
      { keywords: ['banana'], name: 'Ripe Bananas', quantity: '2', unit: 'pieces', substitute: 'Chikoo or dates' },
      { keywords: ['curd', 'yogurt', 'dahi'], name: 'Curd', quantity: '200', unit: 'grams', substitute: 'Greek yogurt' },
      { keywords: ['milk'], name: 'Milk', quantity: '100', unit: 'ml', substitute: 'Oat or almond milk' },
    ],
    instructions: [
      'Peel and cube ripe mango and slice soft bananas.',
      'Blend fruit with chilled curd, milk, and a pinch of cardamom until thick and velvety.',
      'Pour into chilled bowls and serve immediately without needing refined sugar.',
    ],
  },
];

export interface PantryCandidate {
  id: number;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  daysRemaining: number;
}

export function generateRuleBasedRecipes(
  pantry: PantryCandidate[],
  preferredCuisine: string,
  dietaryPreference: string,
  selectedNames: string[] = [],
  maxPrepMinutes?: number,
) {
  const focusNames = new Set(selectedNames.map((n) => n.toLowerCase()));

  const scored = TEMPLATES.filter((t) => {
    if (maxPrepMinutes && t.prepTimeMinutes > maxPrepMinutes) return false;
    if (dietaryPreference === 'Vegan' && t.requiredIngredients.some((i) => i.name.includes('Paneer') || i.name.includes('Curd') || i.name.includes('Milk'))) {
      return false;
    }
    return true;
  }).map((template) => {
    const ingredients: RecipeIngredientDTO[] = [];
    const expiringUsed: string[] = [];
    let score = 0;

    if (template.cuisine.toLowerCase() === preferredCuisine.toLowerCase()) {
      score += 3;
    }

    for (const req of template.requiredIngredients) {
      const match = pantry.find((item) =>
        req.keywords.some((kw) => item.name.toLowerCase().includes(kw)),
      );
      if (match) {
        score += 4;
        if (focusNames.has(match.name.toLowerCase())) {
          score += 5;
        }
        if (match.daysRemaining <= 7) {
          expiringUsed.push(match.name);
          score += match.daysRemaining <= 2 ? 8 : 5;
        }
        ingredients.push({
          name: req.name,
          quantity: req.quantity,
          unit: req.unit,
          isAvailable: true,
          substitute: req.substitute ?? null,
          pantryItemId: match.id,
        });
      } else {
        ingredients.push({
          name: req.name,
          quantity: req.quantity,
          unit: req.unit,
          isAvailable: false,
          substitute: req.substitute ?? null,
          pantryItemId: null,
        });
      }
    }

    const expiringBenefitSummary =
      expiringUsed.length > 0
        ? `Helps use up ${expiringUsed.join(', ')} before expiration.`
        : 'Uses staple pantry items already stocked at home.';

    return {
      score,
      recipe: {
        title: template.title,
        cuisine: template.cuisine,
        description: template.description,
        prepTimeMinutes: template.prepTimeMinutes,
        servings: template.servings,
        estimatedCostInr: template.estimatedCostInr,
        dietaryType: template.dietaryType,
        expiringIngredientsUsed: Array.from(new Set(expiringUsed)),
        expiringBenefitSummary,
        instructions: template.instructions,
        source: 'rule_based' as const,
        imageUrl: template.imageUrl,
        ingredients,
      },
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((entry) => entry.recipe);
}
