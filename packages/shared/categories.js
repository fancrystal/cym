export const DEFAULT_CATEGORIES = Object.freeze(['内蒙专购', '生活用品', '保健食品', '水果', '蔬菜', '水产', '衣服', '家电', '个护清洁', '家居用品', '母婴用品', '数码产品'])

export function categoryName(category) {
  return ['健康食品', '保健适配'].includes(category) ? '保健食品' : (category || '未分类')
}

export function categoryOptions(products) {
  return [...new Set([...DEFAULT_CATEGORIES, ...products.map(product => categoryName(product.category))])]
}

export function filterProducts(products, category, query = '') {
  const keyword = query.trim().toLocaleLowerCase()
  return products.filter(product => (!category || categoryName(product.category) === category) && (!keyword || String(product.name || '').toLocaleLowerCase().includes(keyword)))
}
