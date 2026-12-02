// 商品业务分类：春装 / 夏装 / 秋装 / 冬装 / 快销
export const PRODUCT_CATEGORIES = ['春装', '夏装', '秋装', '冬装', '快销']

export const DEFAULT_CATEGORY = PRODUCT_CATEGORIES[0]

export function normalizeCategory(value) {
  const text = String(value || '').trim()
  return PRODUCT_CATEGORIES.includes(text) ? text : DEFAULT_CATEGORY
}
