import type { Category, MenuItem } from '../types/index';

export function buildCategoryLabelMap(categories: Category[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const cat of categories) {
    map[cat.id] = cat.name;
  }
  return map;
}

export function getMenuStats(menuItems: MenuItem[], categories: Category[]) {
  const totalItems = menuItems.length;
  const availableItems = menuItems.filter((item) => item.available !== false).length;
  const outOfStockItems = totalItems - availableItems;
  const discountedItems = menuItems.filter((item) => (item.discountPercent || 0) > 1).length;
  const visibleCategories = categories.filter((c) => c.visible !== false && c.id !== 'all').length;

  return {
    totalItems,
    availableItems,
    outOfStockItems,
    discountedItems,
    visibleCategories,
  };
}
