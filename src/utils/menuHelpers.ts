import { MenuItem } from '../types';

/**
 * Determines whether a dish accepts savory toppings/add-ons
 * (extra garlic sauce, mozzarella, basmati rice, fries, etc.).
 */
export function isSavoryDishForToppings(item: MenuItem): boolean {
  if (!item) return false;

  if (item.category === 'desserts' || item.category === 'drinks' || item.category === 'appetizers') {
    return false;
  }

  const savoryCategories = [
    'grilled-chicken',
    'broasted',
    'shawarma-meals',
    'shawarma-sandwiches',
    'fatta',
    'shawarma-weight',
    'western-sandwiches',
    'western-meals',
    'grill',
    'crepe',
    'fateela',
  ];

  return savoryCategories.includes(item.category);
}
