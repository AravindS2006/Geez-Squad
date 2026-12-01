/**
 * The Geez food model: turns a journal line written the way people talk ("2 idli, 1 cup
 * sambar, filter coffee", "chicken breast 150g", "1 scoop whey") into foods, portions and
 * nutrition (kcal, protein, carbs, fat, fibre), using a curated table of everyday South Indian
 * and gym foods.
 *
 * It is deterministic: the same words always give the same numbers, every number comes from
 * the table below scaled by the portion, and text it does not recognise is returned as
 * `unknown` instead of guessed, so the person can type its calories. Values are typical
 * home-style servings (approximate, from standard Indian food composition tables and package
 * labels) for coaching conversations; they are estimates, not a dietitian's analysis.
 */
import type { Meal } from './nutrition-foods';

export type Nutrients = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
};
type Unit =
  | 'piece'
  | 'cup'
  | 'glass'
  | 'plate'
  | 'scoop'
  | 'tbsp'
  | 'tsp'
  | 'slice'
  | 'handful'
  | 'can'
  | 'g';

export type Food = Nutrients & {
  id: string;
  name: string;
  /** Lower-case names and spellings people use; the longest match wins. */
  aliases: string[];
  /** The serving the nutrients describe (for `g`, per 100 g). */
  unit: Unit;
  /** Grams (or millilitres for drinks) in one serving, for portions given in g or ml. */
  grams: number;
  /** True for drinks, so ml and glasses convert. */
  drink?: boolean;
  /** The usual meal, used when the person does not choose one. */
  meal?: Exclude<Meal, 'Water'>;
};

const f = (
  id: string,
  name: string,
  aliases: string[],
  unit: Unit,
  grams: number,
  [kcal, protein, carbs, fat, fiber]: [number, number, number, number, number],
  extra: Partial<Pick<Food, 'drink' | 'meal'>> = {},
): Food => ({ id, name, aliases, unit, grams, kcal, protein, carbs, fat, fiber, ...extra });

/** Per serving: [kcal, protein g, carbs g, fat g, fibre g]. */
export const FOODS: Food[] = [
  // South Indian breakfast and tiffin
  f('idli', 'Idli', ['idli', 'idly', 'iddli'], 'piece', 40, [58, 2, 12, 0.2, 0.5], {
    meal: 'Breakfast',
  }),
  f(
    'dosa',
    'Plain dosa',
    ['dosa', 'dosai', 'plain dosa', 'thosai'],
    'piece',
    80,
    [133, 3, 18, 5, 1],
    { meal: 'Breakfast' },
  ),
  f('masala-dosa', 'Masala dosa', ['masala dosa'], 'piece', 180, [250, 5, 35, 10, 3], {
    meal: 'Breakfast',
  }),
  f(
    'ghee-roast',
    'Ghee roast dosa',
    ['ghee roast', 'ghee dosa', 'ghee roast dosa'],
    'piece',
    100,
    [210, 3, 20, 13, 1],
    { meal: 'Breakfast' },
  ),
  f('rava-dosa', 'Rava dosa', ['rava dosa'], 'piece', 100, [180, 3, 25, 7, 1], {
    meal: 'Breakfast',
  }),
  f('uttapam', 'Uttapam', ['uttapam', 'oothappam', 'uthappam'], 'piece', 120, [200, 5, 30, 6, 2], {
    meal: 'Breakfast',
  }),
  f(
    'pongal',
    'Ven pongal',
    ['pongal', 'ven pongal', 'khara pongal'],
    'cup',
    200,
    [300, 9, 45, 9, 3],
    { meal: 'Breakfast' },
  ),
  f('upma', 'Upma', ['upma', 'uppuma', 'rava upma'], 'cup', 200, [250, 6, 38, 8, 3], {
    meal: 'Breakfast',
  }),
  f('poha', 'Poha', ['poha', 'aval', 'aval upma'], 'cup', 160, [250, 5, 40, 7, 2], {
    meal: 'Breakfast',
  }),
  f(
    'vada',
    'Medu vada',
    ['vada', 'vadai', 'medu vada', 'uzhunthu vadai'],
    'piece',
    50,
    [120, 4, 12, 7, 1.5],
    { meal: 'Breakfast' },
  ),
  f('appam', 'Appam', ['appam'], 'piece', 60, [120, 2, 22, 2, 0.5], { meal: 'Breakfast' }),
  f('puttu', 'Puttu', ['puttu'], 'cup', 150, [240, 5, 48, 2, 3], { meal: 'Breakfast' }),
  f(
    'idiyappam',
    'Idiyappam',
    ['idiyappam', 'string hoppers', 'idiappam'],
    'piece',
    35,
    [55, 1, 12, 0.2, 0.3],
    { meal: 'Breakfast' },
  ),
  f(
    'chapati',
    'Chapati',
    ['chapati', 'chapathi', 'roti', 'phulka', 'phulka roti'],
    'piece',
    40,
    [120, 3, 18, 4, 2],
    { meal: 'Dinner' },
  ),
  f(
    'parotta',
    'Parotta',
    ['parotta', 'porotta', 'paratha', 'parota'],
    'piece',
    100,
    [260, 6, 36, 10, 1.5],
    { meal: 'Dinner' },
  ),
  f('poori', 'Poori', ['poori', 'puri'], 'piece', 30, [100, 2, 12, 5, 0.5], { meal: 'Breakfast' }),
  f(
    'oats',
    'Oats porridge',
    ['oats', 'oatmeal', 'oats porridge', 'porridge'],
    'cup',
    240,
    [150, 5, 27, 2.5, 4],
    { meal: 'Breakfast' },
  ),
  f('bread', 'Bread', ['bread', 'white bread', 'toast'], 'slice', 25, [67, 2, 13, 0.8, 0.6], {
    meal: 'Breakfast',
  }),
  f(
    'brown-bread',
    'Brown bread',
    ['brown bread', 'wheat bread', 'whole wheat bread', 'multigrain bread'],
    'slice',
    28,
    [70, 3, 12, 1, 2],
    { meal: 'Breakfast' },
  ),
  // Rice, curries and sides
  f(
    'rice',
    'Cooked rice',
    ['rice', 'white rice', 'steamed rice', 'sadam', 'saadam', 'boiled rice', 'chawal'],
    'cup',
    160,
    [205, 4.3, 45, 0.4, 0.6],
    { meal: 'Lunch' },
  ),
  f(
    'brown-rice',
    'Brown rice',
    ['brown rice', 'red rice', 'matta rice'],
    'cup',
    160,
    [215, 5, 45, 1.8, 3.5],
    { meal: 'Lunch' },
  ),
  f(
    'curd-rice',
    'Curd rice',
    ['curd rice', 'thayir sadam', 'thayir saadam', 'curd sadam'],
    'cup',
    200,
    [230, 6, 35, 7, 1],
    { meal: 'Lunch' },
  ),
  f('lemon-rice', 'Lemon rice', ['lemon rice'], 'cup', 180, [250, 4, 40, 8, 1.5], {
    meal: 'Lunch',
  }),
  f(
    'tamarind-rice',
    'Tamarind rice',
    ['tamarind rice', 'puliyodharai', 'puliyodarai', 'puli sadam'],
    'cup',
    180,
    [280, 4, 45, 10, 2],
    { meal: 'Lunch' },
  ),
  f('khichdi', 'Khichdi', ['khichdi', 'kichdi', 'khichadi'], 'cup', 200, [230, 8, 38, 5, 3], {
    meal: 'Dinner',
  }),
  f(
    'veg-biryani',
    'Veg biryani',
    ['veg biryani', 'vegetable biryani'],
    'plate',
    300,
    [450, 10, 70, 14, 4],
    { meal: 'Lunch' },
  ),
  f(
    'chicken-biryani',
    'Chicken biryani',
    ['biryani', 'chicken biryani', 'briyani', 'chicken briyani'],
    'plate',
    350,
    [600, 30, 70, 22, 3],
    { meal: 'Lunch' },
  ),
  f(
    'mutton-biryani',
    'Mutton biryani',
    ['mutton biryani', 'mutton briyani'],
    'plate',
    350,
    [680, 30, 70, 30, 3],
    { meal: 'Lunch' },
  ),
  f(
    'meals',
    'South Indian meals',
    ['meals', 'full meals', 'thali', 'veg meals', 'south indian meals'],
    'plate',
    600,
    [750, 18, 120, 20, 10],
    { meal: 'Lunch' },
  ),
  f('fried-rice', 'Fried rice', ['fried rice'], 'cup', 200, [240, 5, 38, 7, 1.5], {
    meal: 'Dinner',
  }),
  f(
    'noodles',
    'Noodles',
    ['noodles', 'maggi', 'instant noodles', 'hakka noodles'],
    'plate',
    250,
    [310, 7, 44, 12, 2],
    { meal: 'Dinner' },
  ),
  f('sambar', 'Sambar', ['sambar', 'sambhar', 'sambaar'], 'cup', 240, [130, 6, 18, 4, 4], {
    meal: 'Lunch',
  }),
  f('rasam', 'Rasam', ['rasam', 'saaru'], 'cup', 240, [60, 2, 8, 2, 1], { meal: 'Lunch' }),
  f(
    'dal',
    'Dal',
    ['dal', 'dhal', 'daal', 'paruppu', 'dal tadka', 'dal fry'],
    'cup',
    200,
    [200, 10, 28, 5, 6],
    { meal: 'Lunch' },
  ),
  f(
    'poriyal',
    'Vegetable poriyal',
    [
      'poriyal',
      'stir fry',
      'vegetable stir fry',
      'veg stir fry',
      'sabzi',
      'thoran',
      'vegetable curry',
      'veg curry',
    ],
    'cup',
    150,
    [120, 3, 10, 8, 4],
    { meal: 'Lunch' },
  ),
  f('avial', 'Avial', ['avial', 'aviyal'], 'cup', 150, [160, 3, 12, 11, 4], { meal: 'Lunch' }),
  f('kootu', 'Kootu', ['kootu', 'koottu'], 'cup', 180, [150, 6, 15, 7, 4], { meal: 'Lunch' }),
  f(
    'salad',
    'Vegetable salad',
    ['salad', 'veg salad', 'green salad', 'cucumber salad'],
    'cup',
    120,
    [30, 1.5, 6, 0.2, 2],
    { meal: 'Lunch' },
  ),
  f(
    'coconut-chutney',
    'Coconut chutney',
    ['chutney', 'coconut chutney', 'thengai chutney'],
    'tbsp',
    15,
    [35, 0.5, 1.5, 3, 1],
    { meal: 'Breakfast' },
  ),
  f(
    'chana',
    'Chickpeas (chana)',
    ['chana', 'chickpeas', 'chole', 'channa', 'kondakadalai', 'sundal'],
    'cup',
    164,
    [269, 14.5, 45, 4.2, 12.5],
    { meal: 'Snack' },
  ),
  f('rajma', 'Rajma', ['rajma', 'kidney beans'], 'cup', 180, [225, 15, 40, 1, 11], {
    meal: 'Lunch',
  }),
  f(
    'sprouts',
    'Sprouts',
    ['sprouts', 'moong sprouts', 'sprouts salad', 'green gram sprouts'],
    'cup',
    100,
    [30, 3, 6, 0.2, 1.8],
    { meal: 'Snack' },
  ),
  f(
    'soya',
    'Soya chunks',
    ['soya', 'soya chunks', 'soy chunks', 'meal maker'],
    'cup',
    50,
    [173, 26, 16.5, 0.3, 6.5],
    { meal: 'Lunch' },
  ),
  f('paneer', 'Paneer', ['paneer', 'cottage cheese'], 'g', 100, [265, 18, 3, 20, 0], {
    meal: 'Lunch',
  }),
  f('tofu', 'Tofu', ['tofu'], 'g', 100, [76, 8, 1.9, 4.8, 0.3], { meal: 'Lunch' }),
  // Eggs, meat and fish
  f(
    'egg',
    'Boiled egg',
    ['egg', 'eggs', 'boiled egg', 'boiled eggs', 'whole egg', 'muttai'],
    'piece',
    50,
    [78, 6.3, 0.6, 5.3, 0],
    { meal: 'Breakfast' },
  ),
  f('egg-white', 'Egg white', ['egg white', 'egg whites'], 'piece', 33, [17, 3.6, 0.2, 0.1, 0], {
    meal: 'Breakfast',
  }),
  f(
    'omelette',
    'Omelette (2 eggs)',
    ['omelette', 'omelet', 'omlet', 'egg omelette'],
    'piece',
    120,
    [190, 13, 1, 15, 0],
    { meal: 'Breakfast' },
  ),
  f('egg-curry', 'Egg curry', ['egg curry', 'egg masala'], 'cup', 200, [250, 14, 8, 18, 2], {
    meal: 'Dinner',
  }),
  f(
    'chicken-breast',
    'Chicken breast (grilled)',
    ['chicken breast', 'grilled chicken', 'boiled chicken', 'chicken'],
    'g',
    100,
    [165, 31, 0, 3.6, 0],
    { meal: 'Lunch' },
  ),
  f(
    'chicken-curry',
    'Chicken curry',
    ['chicken curry', 'chicken gravy', 'chicken kuzhambu', 'chicken masala'],
    'cup',
    240,
    [300, 25, 8, 18, 2],
    { meal: 'Lunch' },
  ),
  f(
    'chicken-65',
    'Chicken 65 / fried chicken',
    ['chicken 65', 'fried chicken', 'chicken fry'],
    'g',
    100,
    [290, 22, 10, 18, 0.5],
    { meal: 'Snack' },
  ),
  f(
    'mutton-curry',
    'Mutton curry',
    ['mutton', 'mutton curry', 'mutton gravy', 'goat curry'],
    'cup',
    240,
    [380, 26, 6, 28, 1.5],
    { meal: 'Lunch' },
  ),
  f(
    'fish-curry',
    'Fish curry',
    ['fish curry', 'meen kuzhambu', 'fish gravy'],
    'cup',
    240,
    [250, 22, 6, 15, 1.5],
    { meal: 'Lunch' },
  ),
  f(
    'fish-fry',
    'Fish fry',
    ['fish fry', 'fried fish', 'meen varuval', 'fish'],
    'piece',
    100,
    [200, 20, 5, 11, 0.5],
    { meal: 'Lunch' },
  ),
  f('prawns', 'Prawns', ['prawns', 'prawn', 'shrimp', 'eral'], 'g', 100, [100, 20, 1, 1.5, 0], {
    meal: 'Lunch',
  }),
  // Dairy and drinks
  f('milk', 'Milk (toned)', ['milk', 'toned milk', 'paal'], 'glass', 250, [125, 8, 12, 4.5, 0], {
    drink: true,
    meal: 'Breakfast',
  }),
  f(
    'curd',
    'Curd',
    ['curd', 'yogurt', 'yoghurt', 'dahi', 'thayir'],
    'cup',
    200,
    [120, 7, 9, 6, 0],
    { meal: 'Lunch' },
  ),
  f(
    'greek-yogurt',
    'Greek yogurt',
    ['greek yogurt', 'greek yoghurt', 'hung curd'],
    'cup',
    170,
    [100, 17, 6, 0.7, 0],
    { meal: 'Snack' },
  ),
  f(
    'buttermilk',
    'Buttermilk',
    ['buttermilk', 'mor', 'moru', 'chaas', 'butter milk'],
    'glass',
    250,
    [40, 2, 4, 1.5, 0],
    { drink: true, meal: 'Lunch' },
  ),
  f('lassi', 'Sweet lassi', ['lassi', 'sweet lassi'], 'glass', 250, [220, 8, 35, 6, 0], {
    drink: true,
    meal: 'Snack',
  }),
  f(
    'tea',
    'Tea with milk and sugar',
    ['tea', 'chai', 'masala chai', 'milk tea'],
    'cup',
    150,
    [80, 2, 12, 2.5, 0],
    { drink: true, meal: 'Snack' },
  ),
  f(
    'coffee',
    'Filter coffee',
    ['coffee', 'filter coffee', 'kaapi', 'milk coffee'],
    'cup',
    150,
    [90, 3, 12, 3, 0],
    { drink: true, meal: 'Breakfast' },
  ),
  f(
    'black-coffee',
    'Black coffee',
    ['black coffee', 'americano', 'black tea', 'green tea'],
    'cup',
    200,
    [2, 0.3, 0, 0, 0],
    { drink: true, meal: 'Snack' },
  ),
  f(
    'coconut-water',
    'Tender coconut water',
    ['coconut water', 'tender coconut', 'ilaneer', 'elaneer'],
    'glass',
    240,
    [46, 1.7, 9, 0.5, 2.6],
    { drink: true, meal: 'Snack' },
  ),
  f(
    'juice',
    'Fruit juice',
    ['juice', 'fruit juice', 'orange juice', 'mosambi juice', 'sweet lime juice'],
    'glass',
    250,
    [115, 1, 28, 0.3, 0.5],
    { drink: true, meal: 'Snack' },
  ),
  f(
    'soft-drink',
    'Soft drink',
    ['soft drink', 'coke', 'pepsi', 'cola', 'soda', 'sprite'],
    'can',
    330,
    [140, 0, 35, 0, 0],
    { drink: true, meal: 'Snack' },
  ),
  f('beer', 'Beer', ['beer'], 'can', 330, [145, 1.6, 13, 0, 0], { drink: true, meal: 'Dinner' }),
  f(
    'whey',
    'Whey protein',
    ['whey', 'whey protein', 'protein shake', 'protein powder'],
    'scoop',
    30,
    [120, 24, 3, 1.5, 0],
    { meal: 'Snack' },
  ),
  f('protein-bar', 'Protein bar', ['protein bar'], 'piece', 60, [200, 20, 20, 7, 5], {
    meal: 'Snack',
  }),
  f('cheese', 'Cheese slice', ['cheese', 'cheese slice'], 'slice', 20, [62, 4, 1, 5, 0], {
    meal: 'Snack',
  }),
  // Fruit, nuts and snacks
  f(
    'banana',
    'Banana',
    ['banana', 'bananas', 'vazhaipazham', 'pazham'],
    'piece',
    118,
    [105, 1.3, 27, 0.4, 3.1],
    { meal: 'Snack' },
  ),
  f('apple', 'Apple', ['apple', 'apples'], 'piece', 182, [95, 0.5, 25, 0.3, 4.4], {
    meal: 'Snack',
  }),
  f(
    'orange',
    'Orange',
    ['orange', 'oranges', 'mosambi', 'sweet lime'],
    'piece',
    130,
    [62, 1.2, 15, 0.2, 3.1],
    { meal: 'Snack' },
  ),
  f('papaya', 'Papaya', ['papaya'], 'cup', 145, [62, 0.7, 16, 0.4, 2.5], { meal: 'Snack' }),
  f('guava', 'Guava', ['guava', 'koyya'], 'piece', 100, [68, 2.6, 14, 1, 5.4], { meal: 'Snack' }),
  f('mango', 'Mango', ['mango', 'maambazham'], 'cup', 165, [99, 1.4, 25, 0.6, 2.6], {
    meal: 'Snack',
  }),
  f(
    'watermelon',
    'Watermelon',
    ['watermelon', 'tharpoosani'],
    'cup',
    152,
    [46, 0.9, 11.5, 0.2, 0.6],
    { meal: 'Snack' },
  ),
  f('grapes', 'Grapes', ['grapes'], 'cup', 150, [104, 1.1, 27, 0.2, 1.4], { meal: 'Snack' }),
  f(
    'dates',
    'Dates',
    ['date', 'dates', 'pericham pazham', 'khajur'],
    'piece',
    24,
    [66, 0.4, 18, 0, 1.6],
    { meal: 'Snack' },
  ),
  f(
    'almonds',
    'Almonds',
    ['almond', 'almonds', 'badam'],
    'piece',
    1.2,
    [7, 0.25, 0.26, 0.6, 0.15],
    { meal: 'Snack' },
  ),
  f(
    'cashews',
    'Cashews',
    ['cashew', 'cashews', 'kaju', 'mundhiri'],
    'piece',
    1.5,
    [9, 0.27, 0.5, 0.7, 0.05],
    { meal: 'Snack' },
  ),
  f('walnuts', 'Walnuts', ['walnut', 'walnuts', 'akhrot'], 'piece', 4, [26, 0.6, 0.6, 2.6, 0.3], {
    meal: 'Snack',
  }),
  f(
    'peanuts',
    'Peanuts',
    ['peanut', 'peanuts', 'groundnut', 'groundnuts', 'kadalai', 'verkadalai'],
    'handful',
    30,
    [170, 7.7, 4.8, 14.8, 2.5],
    { meal: 'Snack' },
  ),
  f('peanut-butter', 'Peanut butter', ['peanut butter'], 'tbsp', 16, [95, 3.5, 3.5, 8, 1], {
    meal: 'Breakfast',
  }),
  f(
    'sweet-potato',
    'Sweet potato (boiled)',
    ['sweet potato', 'sakkaravalli kizhangu'],
    'piece',
    130,
    [112, 2, 26, 0.1, 3.9],
    { meal: 'Snack' },
  ),
  f(
    'potato',
    'Potato (boiled)',
    ['potato', 'aloo', 'urulai', 'boiled potato'],
    'piece',
    150,
    [130, 3, 30, 0.2, 2.7],
    { meal: 'Lunch' },
  ),
  f('samosa', 'Samosa', ['samosa', 'samosas'], 'piece', 100, [260, 4, 24, 17, 2], {
    meal: 'Snack',
  }),
  f(
    'bajji',
    'Bajji / bonda',
    ['bajji', 'bhaji', 'bonda', 'pakoda', 'pakora'],
    'piece',
    30,
    [90, 1.5, 9, 5.5, 0.8],
    { meal: 'Snack' },
  ),
  f(
    'biscuit',
    'Biscuit',
    ['biscuit', 'biscuits', 'marie', 'cookie', 'cookies'],
    'piece',
    7,
    [30, 0.5, 5, 0.9, 0.1],
    { meal: 'Snack' },
  ),
  f('murukku', 'Murukku', ['murukku', 'chakli'], 'piece', 20, [100, 1.5, 11, 5.5, 0.5], {
    meal: 'Snack',
  }),
  f('gulab-jamun', 'Gulab jamun', ['gulab jamun', 'jamun'], 'piece', 50, [150, 2, 25, 5, 0.2], {
    meal: 'Snack',
  }),
  f('payasam', 'Payasam', ['payasam', 'kheer', 'paayasam'], 'cup', 200, [300, 7, 45, 10, 1], {
    meal: 'Snack',
  }),
  f(
    'dark-chocolate',
    'Dark chocolate',
    ['dark chocolate', 'chocolate'],
    'piece',
    10,
    [55, 0.7, 4.5, 3.9, 1],
    { meal: 'Snack' },
  ),
  f('ice-cream', 'Ice cream', ['ice cream', 'icecream'], 'scoop', 66, [137, 2.3, 16, 7, 0.5], {
    meal: 'Snack',
  }),
  f('pizza', 'Pizza slice', ['pizza'], 'slice', 107, [285, 12, 36, 10, 2.5], { meal: 'Dinner' }),
  f('burger', 'Burger', ['burger'], 'piece', 150, [350, 15, 40, 14, 2], { meal: 'Dinner' }),
  f('sandwich', 'Sandwich', ['sandwich', 'veg sandwich'], 'piece', 150, [250, 8, 34, 9, 3], {
    meal: 'Snack',
  }),
  f('quinoa', 'Quinoa (cooked)', ['quinoa'], 'cup', 185, [222, 8, 39, 3.6, 5.2], { meal: 'Lunch' }),
  // Fats and sweeteners
  f('ghee', 'Ghee', ['ghee', 'nei'], 'tsp', 5, [45, 0, 0, 5, 0]),
  f(
    'oil',
    'Cooking oil',
    ['oil', 'coconut oil', 'olive oil', 'gingelly oil', 'sesame oil'],
    'tsp',
    5,
    [40, 0, 0, 4.5, 0],
  ),
  f('butter', 'Butter', ['butter'], 'tsp', 5, [36, 0, 0, 4, 0]),
  f('sugar', 'Sugar', ['sugar'], 'tsp', 4, [16, 0, 4, 0, 0]),
  f('jaggery', 'Jaggery', ['jaggery', 'vellam', 'gur'], 'tsp', 5, [19, 0, 4.9, 0, 0]),
  f('honey', 'Honey', ['honey', 'thaen'], 'tsp', 7, [21, 0, 5.7, 0, 0]),
];

/** Serving words people type, mapped to a unit. */
const UNIT_WORDS: [RegExp, Unit | 'ml' | 'kg' | 'l'][] = [
  [/^(g|gm|gms|gram|grams|gr)$/, 'g'],
  [/^(kg|kgs|kilo|kilos)$/, 'kg'],
  [/^(ml|mls|millilitre|milliliter|millilitres|milliliters)$/, 'ml'],
  [/^(l|ltr|litre|liter|litres|liters)$/, 'l'],
  [/^(cup|cups|bowl|bowls|katori|katoris)$/, 'cup'],
  [/^(glass|glasses|tumbler|tumblers)$/, 'glass'],
  [/^(plate|plates)$/, 'plate'],
  [/^(scoop|scoops)$/, 'scoop'],
  [/^(tbsp|tbsps|tablespoon|tablespoons|spoon|spoons)$/, 'tbsp'],
  [/^(tsp|tsps|teaspoon|teaspoons)$/, 'tsp'],
  [/^(slice|slices)$/, 'slice'],
  [/^(handful|handfuls|fistful)$/, 'handful'],
  [/^(can|cans|bottle|bottles)$/, 'can'],
  [/^(piece|pieces|pc|pcs|no|nos|number|numbers)$/, 'piece'],
];
const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  half: 0.5,
  quarter: 0.25,
  couple: 2,
  few: 3,
};
/** Grams per serving word when a food is weighed in another unit (approximate household). */
const HOUSEHOLD_GRAMS: Partial<Record<Unit, number>> = {
  cup: 200,
  glass: 250,
  plate: 350,
  tbsp: 15,
  tsp: 5,
  scoop: 30,
  handful: 30,
  slice: 25,
  can: 330,
};

export type ParsedFood = {
  /** The words this item came from. */
  text: string;
  food: Food;
  /** Servings of the food's own unit (2 idli = 2; 150 g chicken breast = 1.5). */
  servings: number;
  /** How the portion reads, for example "2 pieces" or "150 g". */
  portion: string;
} & Nutrients;

export type FoodParse = {
  items: ParsedFood[];
  unknown: string[];
  /** Plain water mentioned in the line, in ml. */
  waterMl: number;
  total: Nutrients;
};

const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
const round1 = (value: number) => Math.round(value * 10) / 10;

export function addNutrients(a: Nutrients, b: Nutrients): Nutrients {
  return {
    kcal: a.kcal + b.kcal,
    protein: round1(a.protein + b.protein),
    carbs: round1(a.carbs + b.carbs),
    fat: round1(a.fat + b.fat),
    fiber: round1(a.fiber + b.fiber),
  };
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/½/g, ' 0.5 ')
    .replace(/¼/g, ' 0.25 ')
    .replace(/¾/g, ' 0.75 ')
    .replace(/(\d)\s*(g|gm|gms|ml|kg|l)\b/g, '$1 $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/\b(\d+)\s*\/\s*(\d+)\b/g, (_, a: string, b: string) => String(Number(a) / Number(b)))
    .replace(/[^a-z0-9.\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const singular = (word: string) =>
  word.length > 4 && word.endsWith('es') && !word.endsWith('ses')
    ? word.slice(0, -2)
    : word.length > 3 && word.endsWith('s') && !word.endsWith('ss')
      ? word.slice(0, -1)
      : word;

/** Edit distance up to 1 for words of five letters or more (typos like "chapathi"). */
function close(a: string, b: string) {
  if (a === b || singular(a) === singular(b)) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

type Match = { food: Food; start: number; length: number };
/** The food whose alias covers the most words of the phrase (longest alias wins ties). */
function matchFood(words: string[]): Match | null {
  let best: Match | null = null;
  for (const food of FOODS)
    for (const alias of food.aliases) {
      const target = alias.split(' ');
      for (let start = 0; start + target.length <= words.length; start++) {
        if (!target.every((word, k) => close(words[start + k]!, word))) continue;
        if (!best || target.length > best.length) best = { food, start, length: target.length };
      }
    }
  return best;
}

const unitOf = (word: string) => UNIT_WORDS.find(([pattern]) => pattern.test(word))?.[1];
const amountOf = (word: string) =>
  /^\d+(\.\d+)?$/.test(word) ? Number(word) : (NUMBER_WORDS[word] ?? null);

/** Servings of `food` for an amount in a unit, and a readable portion. */
function servingsFor(food: Food, amount: number, unit: ReturnType<typeof unitOf>) {
  const label = (n: number, word: string) => `${round1(n)} ${word}${n === 1 ? '' : 's'}`;
  if (unit === 'g' || unit === 'kg' || unit === 'ml' || unit === 'l') {
    const grams = unit === 'kg' || unit === 'l' ? amount * 1000 : amount;
    return {
      servings: grams / food.grams,
      portion: `${Math.round(grams)} ${unit === 'ml' || unit === 'l' ? 'ml' : 'g'}`,
    };
  }
  if (!unit || unit === food.unit || (unit === 'piece' && food.unit !== 'g'))
    return food.unit === 'g'
      ? // "chicken breast 2" without a unit: two typical 100 g servings.
        { servings: amount, portion: `${Math.round(amount * food.grams)} g` }
      : { servings: amount, portion: label(amount, food.unit) };
  // Another household measure: convert through grams (a cup of chana, a bowl of rice).
  const grams = amount * (HOUSEHOLD_GRAMS[unit] ?? food.grams);
  return { servings: grams / food.grams, portion: label(amount, unit) };
}

/** Splits a journal line into item phrases: commas, "and", "+", "with", new lines. */
export function splitFoodText(text: string) {
  return text
    .split(/[,;\n+&]|\band\b|\bwith\b|\bplus\b/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 30);
}

/** Reads one phrase: "2 idli", "idli x2", "1 cup sambar", "chicken breast 150g". */
export function parseFoodPhrase(phrase: string): ParsedFood | null {
  const words = normalize(phrase)
    .split(' ')
    .filter(
      (word) => word && !['of', 'some', 'small', 'medium', 'large', 'big', 'x'].includes(word),
    );
  const match = matchFood(words);
  if (!match) return null;
  const rest = [...words.slice(0, match.start), ...words.slice(match.start + match.length)];
  let amount: number | null = null;
  let unit: ReturnType<typeof unitOf>;
  for (const word of rest) {
    const asUnit = unitOf(word);
    if (asUnit && !unit) {
      unit = asUnit;
      continue;
    }
    const value = amountOf(word.replace(/^x/, ''));
    if (value !== null && amount === null) amount = value;
  }
  // "half cup" and "1 and a half" are handled by the words; nothing typed means one serving.
  const weighed = unit === 'g' || unit === 'ml' || unit === 'kg' || unit === 'l';
  const quantity = Math.min(weighed ? 5000 : 50, Math.max(0, amount ?? 1));
  if (!quantity) return null;
  const { servings, portion } = servingsFor(match.food, quantity, unit);
  const scale = (value: number) => round1(value * servings);
  return {
    text: phrase.trim(),
    food: match.food,
    servings: round1(servings),
    portion,
    kcal: Math.round(match.food.kcal * servings),
    protein: scale(match.food.protein),
    carbs: scale(match.food.carbs),
    fat: scale(match.food.fat),
    fiber: scale(match.food.fiber),
  };
}

/** Water in a phrase ("2 glasses of water", "1.5 l water"), in ml; null when it is not water. */
export function parseWater(phrase: string): number | null {
  const words = normalize(phrase).split(' ');
  if (!words.includes('water') || words.includes('coconut')) return null;
  let amount: number | null = null;
  let unit: ReturnType<typeof unitOf>;
  for (const word of words) {
    const asUnit = unitOf(word);
    if (asUnit && !unit) unit = asUnit;
    else if (amount === null) amount = amountOf(word);
  }
  const quantity = amount ?? 1;
  const ml =
    unit === 'ml'
      ? quantity
      : unit === 'l'
        ? quantity * 1000
        : unit === 'cup'
          ? quantity * 200
          : unit === 'can'
            ? quantity * 500
            : quantity * 250;
  return Math.min(20000, Math.max(0, Math.round(ml)));
}

/** Reads a whole journal line into foods, water, totals and the phrases it did not recognise. */
export function parseFoodText(text: string): FoodParse {
  const items: ParsedFood[] = [];
  const unknown: string[] = [];
  let waterMl = 0;
  // "coffee with milk" or "tea with milk and sugar" is one drink: its milk and sugar are
  // already in the serving, so they are not added again.
  const cleaned = text.replace(
    /\b(tea|chai|coffee|kaapi)\s+with\s+(milk|sugar)(\s+and\s+(milk|sugar))?/gi,
    '$1',
  );
  for (const phrase of splitFoodText(cleaned)) {
    const water = parseWater(phrase);
    if (water !== null) {
      waterMl += water;
      continue;
    }
    const item = parseFoodPhrase(phrase);
    if (item) items.push(item);
    else if (/[a-z]/i.test(phrase)) unknown.push(phrase);
  }
  return {
    items,
    unknown,
    waterMl: Math.min(20000, waterMl),
    total: items.reduce<Nutrients>(addNutrients, ZERO),
  };
}

/** The meal most of the items belong to, else `fallback` (usually the time of day). */
export function likelyMeal(
  items: ParsedFood[],
  fallback: Exclude<Meal, 'Water'>,
): Exclude<Meal, 'Water'> {
  const votes = new Map<string, number>();
  for (const item of items)
    if (item.food.meal) votes.set(item.food.meal, (votes.get(item.food.meal) ?? 0) + item.kcal);
  const top = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
  return (top?.[0] as Exclude<Meal, 'Water'> | undefined) ?? fallback;
}

/** A short description for the journal entry: "2 idli, 1 cup sambar, filter coffee". */
export function describeFoods(items: ParsedFood[]) {
  return items
    .map((item) =>
      item.food.unit === 'g' || /ml|g$/.test(item.portion)
        ? `${item.food.name} ${item.portion}`
        : `${round1(item.servings)} × ${item.food.name}`,
    )
    .join(', ')
    .slice(0, 500);
}
