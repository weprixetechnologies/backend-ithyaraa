/**
 * Parse a JSON array, JS array, or comma-separated list into unique trimmed string IDs.
 */
function parseIdList(value) {
    if (value === null || value === undefined || value === '') return [];
    let arr = value;
    if (typeof arr === 'string') {
        const trimmed = arr.trim();
        if (!trimmed) return [];
        try {
            const parsed = JSON.parse(trimmed);
            arr = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
            arr = trimmed.split(',');
        }
    }
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of arr) {
        if (entry === null || entry === undefined) continue;
        const id = typeof entry === 'object'
            ? (entry.categoryID ?? entry.productID ?? entry.id ?? '')
            : entry;
        const s = String(id).trim();
        if (s && !seen.has(s)) {
            seen.add(s);
            out.push(s);
        }
    }
    return out;
}

/**
 * Extract category IDs (as strings) from product.categories (JSON string or array of objects/IDs).
 */
function extractCategoryIds(rawCategories) {
    if (!rawCategories) return [];
    let arr = rawCategories;
    if (typeof arr === 'string') {
        try {
            arr = JSON.parse(arr);
        } catch {
            return [];
        }
    }
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of arr) {
        if (entry === null || entry === undefined) continue;
        const id = typeof entry === 'object'
            ? (entry.categoryID ?? entry.id ?? entry.category_id)
            : entry;
        if (id !== null && id !== undefined && String(id).trim() !== '') {
            const s = String(id).trim();
            if (!seen.has(s)) {
                seen.add(s);
                out.push(s);
            }
        }
    }
    return out;
}

/**
 * Fetch authoritative DB metadata (type, offerID, categories, active flash sale, offers membership)
 * for a list of productIDs.
 */
async function fetchProductEligibilityContext(productIDs = [], conn = null) {
    const executor = conn || require('./dbconnect');
    const uniqueIds = [...new Set((productIDs || []).map((id) => String(id || '').trim()).filter(Boolean))];
    const productMap = new Map();
    const activeFlashProductIDs = new Set();
    const activeOfferProductIDs = new Set();

    if (uniqueIds.length === 0) {
        return { productMap, activeFlashProductIDs, activeOfferProductIDs };
    }

    const placeholders = uniqueIds.map(() => '?').join(',');

    // 1. Product rows (type, offerID, categories)
    const [prodRows] = await executor.query(
        `SELECT productID, type, offerID, categories FROM products WHERE productID IN (${placeholders})`,
        uniqueIds
    );
    for (const row of prodRows || []) {
        productMap.set(String(row.productID), row);
        if (row.offerID !== null && row.offerID !== undefined && String(row.offerID).trim() !== '') {
            activeOfferProductIDs.add(String(row.productID));
        }
    }

    // 2. Active flash sale items
    try {
        const [fsRows] = await executor.query(
            `SELECT DISTINCT fsi.productID
             FROM flash_sale_items fsi
             JOIN flash_sale_details fsd ON fsi.saleID = fsd.saleID
             WHERE fsi.productID IN (${placeholders})
               AND fsd.status = 'active'
               AND NOW() BETWEEN fsd.startTime AND fsd.endTime`,
            uniqueIds
        );
        for (const row of fsRows || []) {
            activeFlashProductIDs.add(String(row.productID));
        }
    } catch (err) {
        console.error('[couponEligibility] Flash sale lookup error:', err.message);
    }

    // 3. Offers table membership (products JSON array)
    try {
        const [offerRows] = await executor.query('SELECT offerID, products FROM offers');
        for (const offer of offerRows || []) {
            let list = offer.products;
            if (typeof list === 'string') {
                try {
                    list = JSON.parse(list);
                } catch {
                    list = [];
                }
            }
            if (Array.isArray(list)) {
                for (const pid of list) {
                    const s = String(pid || '').trim();
                    if (s && uniqueIds.includes(s)) {
                        activeOfferProductIDs.add(s);
                    }
                }
            }
        }
    } catch (err) {
        console.error('[couponEligibility] Offers lookup error:', err.message);
    }

    return { productMap, activeFlashProductIDs, activeOfferProductIDs };
}

/**
 * Determine if an item is excluded from coupons altogether
 * (combo, make_combo, flash sale, or existing offer product).
 */
function checkItemExclusion(item, context = {}) {
    const pid = String(item?.productID || '').trim();
    const dbProd = context.productMap?.get(pid);
    const productType = String(item?.productType || dbProd?.type || '').toLowerCase();

    if (productType === 'combo' || productType === 'make_combo') {
        return { excluded: true, reason: 'combo_or_make_combo' };
    }

    const isFlash =
        item?.isFlashSale === 1 ||
        item?.isFlashSale === true ||
        context.activeFlashProductIDs?.has(pid);

    if (isFlash) {
        return { excluded: true, reason: 'flash_sale' };
    }

    const hasOfferField = (val) => val !== null && val !== undefined && String(val).trim() !== '';
    const hasOffer =
        hasOfferField(item?.offerID) ||
        hasOfferField(item?.currentProductOfferID) ||
        hasOfferField(dbProd?.offerID) ||
        context.activeOfferProductIDs?.has(pid);

    if (hasOffer) {
        return { excluded: true, reason: 'offer_product' };
    }

    return { excluded: false, reason: null };
}

/**
 * Determine if an item matches a coupon's category/product whitelist (if configured).
 */
function matchesCouponScope(item, coupon, context = {}) {
    const allowedCategories = parseIdList(coupon?.applicableCategories);
    const allowedProducts = parseIdList(coupon?.applicableProducts);

    // No category or product restrictions => applicable to all non-excluded items
    if (allowedCategories.length === 0 && allowedProducts.length === 0) {
        return true;
    }

    const pid = String(item?.productID || '').trim();
    if (allowedProducts.length > 0 && allowedProducts.includes(pid)) {
        return true;
    }

    if (allowedCategories.length > 0) {
        const dbProd = context.productMap?.get(pid);
        const rawCats = item?.productCategories ?? item?.categories ?? dbProd?.categories;
        const itemCats = extractCategoryIds(rawCats);
        if (itemCats.some((catId) => allowedCategories.includes(catId))) {
            return true;
        }
    }

    return false;
}

const EXCLUSION_ERROR_MESSAGE =
    'No eligible products found for this coupon. Coupons cannot be applied to combo, make combo, flash sale, or existing offer products.';

const SCOPE_ERROR_MESSAGE =
    'This coupon is not applicable to the selected categories or products.';

module.exports = {
    parseIdList,
    extractCategoryIds,
    fetchProductEligibilityContext,
    checkItemExclusion,
    matchesCouponScope,
    EXCLUSION_ERROR_MESSAGE,
    SCOPE_ERROR_MESSAGE,
};
