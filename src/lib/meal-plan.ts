import { parseFoodText } from './food-model';
import type { MealWeek } from './nutrition';

export const mealSlots = ['Breakfast', 'Lunch', 'Snack', 'Dinner'] as const;
export const weekDays = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
export const mealIdeas = [
  {
    slot: 'Breakfast',
    line: '2 idli, 1 cup sambar',
    ingredients: ['Idli batter', 'Toor dal', 'Tamarind', 'Vegetables'],
    method:
      'Steam fermented batter in idli moulds. Serve with dal simmered with vegetables and tamarind.',
  },
  {
    slot: 'Breakfast',
    line: '1 dosa, 1 cup sambar',
    ingredients: ['Dosa batter', 'Toor dal', 'Vegetables'],
    method: 'Spread a thin layer of batter on a hot tawa. Cook until crisp and serve with sambar.',
  },
  {
    slot: 'Breakfast',
    line: '1 cup upma, 2 boiled eggs',
    meat: true,
    ingredients: ['Rava', 'Vegetables', 'Eggs'],
    method:
      'Toast rava, add vegetables and hot water, then cook until soft. Serve with fully cooked eggs.',
  },
  {
    slot: 'Lunch',
    line: '1 cup rice, 1 cup sambar, 1 cup poriyal',
    ingredients: ['Rice', 'Toor dal', 'Vegetables', 'Coconut'],
    method:
      'Cook the rice and dal separately. Temper seasonal vegetables and finish with grated coconut.',
  },
  {
    slot: 'Lunch',
    line: '1 cup curd rice, 1 cup chana',
    ingredients: ['Rice', 'Curd', 'Chickpeas'],
    method:
      'Mix freshly cooked, cooled rice with curd. Serve with cooked chickpeas tempered with curry leaves.',
  },
  {
    slot: 'Lunch',
    line: '1 cup rice, 1 cup fish curry',
    meat: true,
    ingredients: ['Rice', 'Fish', 'Tamarind', 'Tomatoes'],
    method: 'Simmer a tamarind and tomato gravy, add fish and cook through. Serve with rice.',
  },
  {
    slot: 'Snack',
    line: '1 banana, 1 cup curd',
    ingredients: ['Bananas', 'Curd'],
    method: 'Slice a banana into plain curd just before serving.',
  },
  {
    slot: 'Snack',
    line: '1 cup sundal',
    ingredients: ['Chickpeas', 'Coconut', 'Curry leaves'],
    method: 'Soak and cook chickpeas until tender. Toss with tempered curry leaves and coconut.',
  },
  {
    slot: 'Snack',
    line: '2 boiled eggs',
    meat: true,
    ingredients: ['Eggs'],
    method: 'Boil eggs until both whites and yolks are firm. Peel before serving.',
  },
  {
    slot: 'Dinner',
    line: '2 chapati, 100 g paneer',
    ingredients: ['Wheat flour', 'Paneer'],
    method: 'Cook whole wheat chapatis on a tawa. Serve with lightly seasoned paneer.',
  },
  {
    slot: 'Dinner',
    line: '1 cup rice, 1 cup rasam, 1 cup poriyal',
    ingredients: ['Rice', 'Tamarind', 'Tomatoes', 'Vegetables'],
    method:
      'Simmer tomatoes with tamarind and pepper for rasam. Serve with rice and vegetable poriyal.',
  },
  {
    slot: 'Dinner',
    line: '2 chapati, 1 cup chicken curry',
    meat: true,
    ingredients: ['Wheat flour', 'Chicken', 'Tomatoes', 'Onions'],
    method:
      'Simmer chicken in a spiced onion and tomato gravy until cooked through. Serve with chapatis.',
  },
] as const;
export function emptyWeek(): MealWeek {
  return weekDays.map(() => ({ Breakfast: '', Lunch: '', Snack: '', Dinner: '' }));
}
export function mealShopping(week: MealWeek) {
  const ingredients = new Set<string>();
  const portions = new Map<string, number>();
  const custom = new Set<string>();
  for (const day of week)
    for (const slot of mealSlots) {
      const line = day[slot].trim();
      if (!line) continue;
      const recipe = mealIdeas.find((idea) => idea.line === line);
      if (recipe) for (const ingredient of recipe.ingredients) ingredients.add(ingredient);
      else custom.add(line);
      for (const item of parseFoodText(line).items) {
        const unit = item.food.unit;
        const key = item.food.name + ' (' + unit + ')';
        portions.set(key, (portions.get(key) ?? 0) + item.servings * (unit === 'g' ? 100 : 1));
      }
    }
  return {
    ingredients: [...ingredients].sort(),
    custom: [...custom],
    portions: [...portions].map(([name, total]) => ({ name, total: Math.round(total * 10) / 10 })),
  };
}
