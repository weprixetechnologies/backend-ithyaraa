const db = require('./dbconnect');

const INHOUSE_IDENTIFIERS = new Set([
    'inhouse',
    'in-house',
    'in house',
    'in-house brand',
    'inhouse brand',
    'ithyaraa',
    'ithyaraa-inhouse',
    'admin',
    'brandname',
]);

// Cache of partner brand users keyed by uid and lowercase username
let brandLookupCache = {
    expiresAt: 0,
    byUid: new Map(),
    byUsername: new Map(),
};

const CACHE_TTL_MS = 60 * 1000; // 1 minute lightweight cache

async function getBrandLookupMaps() {
    const now = Date.now();
    if (now < brandLookupCache.expiresAt && brandLookupCache.byUid.size > 0) {
        return brandLookupCache;
    }

    try {
        const [rows] = await db.query(
            `SELECT uid, username, name FROM users WHERE role = 'brand'`
        );
        const byUid = new Map();
        const byUsername = new Map();
        for (const r of rows || []) {
            const displayName = (r.name && String(r.name).trim()) || (r.username && String(r.username).trim()) || '';
            if (r.uid && displayName) {
                byUid.set(String(r.uid).trim(), displayName);
            }
            if (r.username && displayName) {
                byUsername.set(String(r.username).trim().toLowerCase(), displayName);
            }
        }
        brandLookupCache = {
            expiresAt: now + CACHE_TTL_MS,
            byUid,
            byUsername,
        };
    } catch (err) {
        console.error('[brandHelper] Failed to load brand lookup maps:', err.message);
    }
    return brandLookupCache;
}

function invalidateBrandLookupCache() {
    brandLookupCache.expiresAt = 0;
}

function isInhouseIdentifier(value) {
    if (value === null || value === undefined) return true;
    const norm = String(value).trim().toLowerCase();
    if (!norm) return true;
    return INHOUSE_IDENTIFIERS.has(norm);
}

/**
 * Synchronously resolve a product's display brand name given optional lookup maps
 */
function resolveBrandDisplayNameSync(brand, brandID, joinedBrandName = null, maps = null) {
    // 1. Joined user.name from SQL wins if brandID is a partner brand
    if (joinedBrandName && String(joinedBrandName).trim() && !isInhouseIdentifier(brandID)) {
        return String(joinedBrandName).trim();
    }

    // 2. Lookup by brandID in partner brand map
    if (brandID && maps?.byUid) {
        const uidMatch = maps.byUid.get(String(brandID).trim());
        if (uidMatch) return uidMatch;
    }

    // 3. Explicit inhouse check on brandID or brand
    const brandStr = brand != null ? String(brand).trim() : '';
    const brandIdStr = brandID != null ? String(brandID).trim() : '';

    if (isInhouseIdentifier(brandIdStr) && (isInhouseIdentifier(brandStr) || !brandStr)) {
        return 'ITHYARAA';
    }
    if (INHOUSE_IDENTIFIERS.has(brandStr.toLowerCase())) {
        return 'ITHYARAA';
    }

    // 4. If stored brand string is actually a partner brand's username (e.g. "seyari_01"), swap for their display name
    if (brandStr && maps?.byUsername) {
        const usernameMatch = maps.byUsername.get(brandStr.toLowerCase());
        if (usernameMatch) return usernameMatch;
    }

    return brandStr || 'ITHYARAA';
}

/**
 * Normalize an array of product/item objects in-place (or cloned) so `brand` and `brandName`
 * consistently hold `'ITHYARAA'` for in-house items and the brand's actual `name` (never username).
 */
async function normalizeProductsBrands(items) {
    if (!Array.isArray(items) || items.length === 0) return items;
    const maps = await getBrandLookupMaps();
    return items.map((item) => normalizeSingleProductBrandWithMaps(item, maps));
}

function normalizeSingleProductBrandWithMaps(item, maps) {
    if (!item || typeof item !== 'object') return item;
    const rawBrand = item.brand ?? item.brandName ?? item.productBrand ?? null;
    const rawBrandID = item.brandID ?? null;
    const joinedName = item.joinedBrandName ?? item.userBrandName ?? null;
    const resolved = resolveBrandDisplayNameSync(rawBrand, rawBrandID, joinedName, maps);

    const out = { ...item };
    if ('joinedBrandName' in out) delete out.joinedBrandName;
    if ('userBrandName' in out) delete out.userBrandName;
    out.brand = resolved;
    out.brandName = resolved;
    return out;
}

async function normalizeProductBrand(item) {
    if (!item || typeof item !== 'object') return item;
    const maps = await getBrandLookupMaps();
    return normalizeSingleProductBrandWithMaps(item, maps);
}

/**
 * Recursively normalize brand/brandName on section entries (`{ products: [ { ..., products: [...] } ] }`)
 */
async function normalizeSectionEntriesBrands(entries) {
    if (!entries) return entries;
    const maps = await getBrandLookupMaps();
    const normalizeList = (list) =>
        Array.isArray(list)
            ? list.map((p) => {
                  const normalized = normalizeSingleProductBrandWithMaps(p, maps);
                  if (Array.isArray(normalized.products)) {
                      normalized.products = normalizeList(normalized.products);
                  }
                  return normalized;
              })
            : list;

    if (Array.isArray(entries)) {
        return entries.map((entry) => {
            if (!entry || typeof entry !== 'object') return entry;
            if (Array.isArray(entry.products)) {
                return { ...entry, products: normalizeList(entry.products) };
            }
            return entry;
        });
    }
    if (typeof entries === 'object' && Array.isArray(entries.products)) {
        return { ...entries, products: normalizeList(entries.products) };
    }
    return entries;
}

/**
 * Look up actual brand display name (users.name) by uid, falling back safely.
 */
async function fetchBrandNameByUid(uid) {
    if (!uid || isInhouseIdentifier(uid)) return 'ITHYARAA';
    try {
        const [rows] = await db.query(
            `SELECT name, username FROM users WHERE uid = ? LIMIT 1`,
            [uid]
        );
        if (rows && rows.length > 0) {
            return (rows[0].name && String(rows[0].name).trim()) ||
                   (rows[0].username && String(rows[0].username).trim()) ||
                   'ITHYARAA';
        }
    } catch (err) {
        console.error('[brandHelper] fetchBrandNameByUid error:', err.message);
    }
    return 'ITHYARAA';
}

module.exports = {
    INHOUSE_IDENTIFIERS,
    isInhouseIdentifier,
    getBrandLookupMaps,
    invalidateBrandLookupCache,
    resolveBrandDisplayNameSync,
    normalizeProductsBrands,
    normalizeProductBrand,
    normalizeSectionEntriesBrands,
    fetchBrandNameByUid,
};
