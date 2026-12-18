/**
 * Cache key scopes
 *
 * RULES:
 * - No Redis calls
 * - No JSON/stringify logic
 * - No "cache:" prefix
 */

const { buildPaginatedKey } = require('./cacheKeyUtils');

const SCOPE = {
  // ========== PRODUCTS ==========
  PRODUCTS_ALL: 'cache:products:all',

  PRODUCTS_PAGE: (page, limit, filters = {}) =>
    buildPaginatedKey('products:page', page, limit, filters),

  PRODUCT_DETAIL: (productID) =>
    `cache:products:detail:${productID}`,

  // ========== SHOP / PUBLIC ==========
  SHOP_PRODUCTS_PAGE: (page, limit, filters = {}) =>
    buildPaginatedKey('shop:products', page, limit, filters),

  // ========== CATEGORIES ==========
  CATEGORIES_ALL: 'cache:categories:all',
  CATEGORIES_FEATURED: 'cache:categories:featured',
  CATEGORY_DETAIL: (categoryID) => `cache:categories:detail:${categoryID}`,
  CATEGORY_BRANDS: (categoryID) => `cache:categories:brands:${categoryID}`,
  CATEGORIES_BRANDS_MAP: 'cache:categories:brands_map',
  CATEGORIES_MEGAMENU_BRANDS: 'cache:categories:megamenu_brands',

  // ========== OFFERS ==========
  OFFERS_ALL: 'cache:offers:all',
  OFFERS_LIST: 'cache:offers:list',
  OFFER_ACTIVE: (offerID) => `cache:offers:active:${offerID}`,

  // ========== FLASH SALES ==========
  FLASH_ACTIVE: (productID) => `cache:flash:active:${productID}`,

  // ========== HOMEPAGE ==========
  // Top-level home data (used by section-items/home API)
  HOME_DATA: 'cache:home:data',
  CUSTOM_TABBED_CATEGORIES: 'cache:home:custom_tabbed',
  HOMEPAGE_REVIEWS: 'cache:home:reviews',

  // ========== OFFER PAGE ==========
  OFFER_PAGE_DATA: 'cache:offer:page_data',
};

module.exports = { SCOPE };
