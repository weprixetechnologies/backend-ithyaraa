const db = require('../utils/dbconnect'); // your DB connection
const { getCache, setCache } = require('../utils/cacheHelper');
const { SCOPE } = require('../utils/cacheScopes');
const { normalizeProductsBrands } = require('../utils/brandHelper');

let hasIsFlashSaleColumn = null;
async function ensureCartItemsSchema() {
    if (hasIsFlashSaleColumn !== null) return hasIsFlashSaleColumn;
    try {
        const [cols] = await db.query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cart_items' AND COLUMN_NAME = 'isFlashSale'`
        );
        hasIsFlashSaleColumn = (cols && cols.length > 0);
    } catch (_) {
        hasIsFlashSaleColumn = false;
    }
    return hasIsFlashSaleColumn;
}

// Fetch product by productID
async function getProductByID(productID) {
    const [rows] = await db.query(
        `SELECT productID, name, featuredImage, offerID, salePrice, regularPrice , brandID, dressTypes
     FROM products 
     WHERE productID = ?`,
        [productID]
    );
    return rows[0] || null;
}

// Get or create cartDetail for a user
async function getOrCreateCart(uid) {
    const [existing] = await db.query(
        `SELECT * FROM cartDetail WHERE uid = ? LIMIT 1`,
        [uid]
    );
    if (existing.length > 0) return existing[0];

    const [result] = await db.query(
        `INSERT INTO cartDetail (uid, subtotal, total, totalDiscount, anyModifications, modified) 
     VALUES (?, 0, 0, 0, FALSE, FALSE)`,
        [uid]
    );
    const [newCart] = await db.query(
        `SELECT * FROM cartDetail WHERE cartID = ?`,
        [result.insertId]
    );
    return newCart[0];
}

// Check if cart already has this product
async function getCartItem(cartID, productID) {
    const [rows] = await db.query(
        `SELECT ci.*, 
                CASE WHEN ci.brandID IS NULL OR LOWER(ci.brandID) = 'inhouse' THEN 'ITHYARAA' 
                     ELSE COALESCE(NULLIF(TRIM(u.name), ''), 'ITHYARAA') 
                END AS brandName 
         FROM cart_items ci 
         LEFT JOIN users u ON ci.brandID = u.uid 
         WHERE ci.cartID = ? AND ci.productID = ? LIMIT 1`,
        [cartID, productID]
    );
    return rows[0] || null;
}

async function getCartItemByID(cartItemID) {
    const [rows] = await db.query(
        `SELECT ci.*, 
                CASE WHEN ci.brandID IS NULL OR LOWER(ci.brandID) = 'inhouse' THEN 'ITHYARAA' 
                     ELSE COALESCE(NULLIF(TRIM(u.name), ''), 'ITHYARAA') 
                END AS brandName 
         FROM cart_items ci 
         LEFT JOIN users u ON ci.brandID = u.uid 
         WHERE ci.cartItemID = ? LIMIT 1`,
        [cartItemID]
    );
    return rows[0] || null;
}

// Insert new cart item
async function insertCartItem(data) {
    const {
        cartID, uid, productID, quantity,
        regularPrice, salePrice, overridePrice,
        unitPriceBefore, unitPriceAfter,
        lineTotalBefore, lineTotalAfter,
        offerID, name, featuredImage, variationID, variationName, brandID, customInputs, isFlashSale
    } = data;

    const hasFlash = await ensureCartItemsSchema();
    let result;
    if (hasFlash) {
        [result] = await db.query(
            `INSERT INTO cart_items (
          cartID, uid, productID, quantity,
          regularPrice, salePrice, overridePrice,
          unitPriceBefore, unitPriceAfter,
          lineTotalBefore, lineTotalAfter,
          offerID, offerApplied, offerStatus, appliedOfferID,
          name, featuredImage, variationID, variationName, brandID, custom_inputs, isFlashSale, selected
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, 'none', NULL, ?, ?,?,?,?,?, ?, TRUE)`,
            [
                cartID, uid, productID, quantity,
                regularPrice, salePrice, overridePrice,
                unitPriceBefore, unitPriceAfter,
                lineTotalBefore, lineTotalAfter,
                offerID, name, featuredImage, variationID, variationName, brandID,
                customInputs ? JSON.stringify(customInputs) : null,
                isFlashSale ? 1 : 0
            ]
        );
    } else {
        [result] = await db.query(
            `INSERT INTO cart_items (
          cartID, uid, productID, quantity,
          regularPrice, salePrice, overridePrice,
          unitPriceBefore, unitPriceAfter,
          lineTotalBefore, lineTotalAfter,
          offerID, offerApplied, offerStatus, appliedOfferID,
          name, featuredImage, variationID, variationName, brandID, custom_inputs, selected
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, 'none', NULL, ?, ?,?,?,?, ?, TRUE)`,
            [
                cartID, uid, productID, quantity,
                regularPrice, salePrice, overridePrice,
                unitPriceBefore, unitPriceAfter,
                lineTotalBefore, lineTotalAfter,
                offerID, name, featuredImage, variationID, variationName, brandID,
                customInputs ? JSON.stringify(customInputs) : null
            ]
        );
    }
    const [inserted] = await db.query(
        `SELECT ci.*, 
                CASE WHEN ci.brandID IS NULL OR LOWER(ci.brandID) = 'inhouse' THEN 'ITHYARAA' 
                     ELSE COALESCE(NULLIF(TRIM(u.name), ''), 'ITHYARAA') 
                END AS brandName 
         FROM cart_items ci 
         LEFT JOIN users u ON ci.brandID = u.uid 
         WHERE ci.cartItemID = ?`,
        [result.insertId]
    );
    return inserted[0];
}

// Update quantity if product already exists in cart
async function updateCartItemQuantity(cartItemID, quantity, lineTotalBefore, lineTotalAfter) {
    await db.query(
        `UPDATE cart_items 
     SET quantity = ?, 
         lineTotalBefore = ?, 
         lineTotalAfter = ?, 
         updatedAt = NOW()
     WHERE cartItemID = ?`,
        [quantity, lineTotalBefore, lineTotalAfter, cartItemID]
    );
    const [updated] = await db.query(
        `SELECT ci.*, 
                CASE WHEN ci.brandID IS NULL OR LOWER(ci.brandID) = 'inhouse' THEN 'ITHYARAA' 
                     ELSE COALESCE(NULLIF(TRIM(u.name), ''), 'ITHYARAA') 
                END AS brandName 
         FROM cart_items ci 
         LEFT JOIN users u ON ci.brandID = u.uid 
         WHERE ci.cartItemID = ?`,
        [cartItemID]
    );
    return updated[0];
}

async function getCartItemWithVariation(cartID, productID, variationID) {
    const [rows] = await db.query(
        `SELECT ci.*, 
                CASE WHEN ci.brandID IS NULL OR LOWER(ci.brandID) = 'inhouse' THEN 'ITHYARAA' 
                     ELSE COALESCE(NULLIF(TRIM(u.name), ''), 'ITHYARAA') 
                END AS brandName 
         FROM cart_items ci 
         LEFT JOIN users u ON ci.brandID = u.uid 
         WHERE ci.cartID = ? AND ci.productID = ? AND ci.variationID <=> ? 
         LIMIT 1`,
        [cartID, productID, variationID]
    );
    return rows[0] || null;
}
async function updateCartTotals(cartID) {
    // 1) subtotal = sum(regularPrice * quantity), total = sum(lineTotalAfter) - only selected items
    const [sumRows] = await db.query(
        `SELECT
       COALESCE(ROUND(SUM(regularPrice * quantity), 2), 0.00) AS subtotal,
       COALESCE(ROUND(SUM(lineTotalAfter), 2), 0.00) AS total
     FROM cart_items
     WHERE cartID = ? AND (selected = TRUE OR selected IS NULL)`,
        [cartID]
    );

    const subtotal = Number(sumRows[0].subtotal) || 0;
    const total = Number(sumRows[0].total) || 0;
    const totalDiscount = Number((subtotal - total).toFixed(2));

    // 2) anyModifications: any item where unitPriceBefore != unitPriceAfter (null-safe) - only selected items
    const [modRows] = await db.query(
        `SELECT COUNT(*) AS cnt
     FROM cart_items
     WHERE cartID = ?
       AND (selected = TRUE OR selected IS NULL)
       AND NOT (unitPriceBefore <=> unitPriceAfter)`,
        [cartID]
    );
    const anyModifications = (modRows[0].cnt || 0) > 0;

    // 3) persist the cartDetail. We set modified = FALSE because a new/updated item means pricing must be re-applied.
    await db.query(
        `UPDATE cartDetail
     SET subtotal = ?, total = ?, totalDiscount = ?, anyModifications = ?, modified = FALSE, updatedAt = NOW()
     WHERE cartID = ?`,
        [subtotal, total, totalDiscount, anyModifications ? 1 : 0, cartID]
    );

    // 4) return updated cartDetail
    const [updatedCart] = await db.query(
        `SELECT * FROM cartDetail WHERE cartID = ? LIMIT 1`,
        [cartID]
    );
    return updatedCart[0] || null;
}

async function getCartModifiedFlag(uid) {
    const [rows] = await db.query(
        `SELECT modified FROM cartDetail WHERE uid = ? LIMIT 1`,
        [uid]
    );
    return rows[0]?.modified ?? null;
}

async function getCartItems(uid) {
    const query = `
        SELECT 
            ci.*,
            v.variationSlug AS variationName,
            v.variationValues,
            v.variationStock,
            p.type AS productType,
            p.status AS productStatus,
            p.offerID AS currentProductOfferID,
            p.categories AS productCategories,
            p.description,
            CASE WHEN ci.brandID IS NULL OR LOWER(ci.brandID) = 'inhouse' THEN 'ITHYARAA' 
                 ELSE COALESCE(NULLIF(TRIM(u.name), ''), 'ITHYARAA') 
            END AS brandName
        FROM cart_items ci
        LEFT JOIN variations v ON ci.variationID = v.variationID
        LEFT JOIN products p ON ci.productID = p.productID
        LEFT JOIN users u ON ci.brandID = u.uid
        WHERE ci.uid = ?
        ORDER BY ci.cartItemID ASC
    `;

    const [rows] = await db.query(query, [uid]);

    // Parse variationValues and custom_inputs if JSON
    return rows.map(item => ({
        ...item,
        variationValues: item.variationValues ? JSON.parse(item.variationValues) : [],
        custom_inputs: item.custom_inputs ? JSON.parse(item.custom_inputs) : null
    }));
}


async function getOfferByID(offerID) {
    const [rows] = await db.query(
        `SELECT * FROM offers WHERE offerID = ? LIMIT 1`,
        [offerID]
    );
    return rows[0] || null;
}

async function getActiveOfferByID(offerID) {
    if (!offerID) return null;

    const cacheKey = SCOPE.OFFER_ACTIVE(offerID);

    // Try cache first
    try {
        const cached = await getCache(cacheKey);
        if (cached) {
            return cached;
        }
    } catch (err) {
        console.error('offer cache get error', err);
        // fall through to DB
    }

    // Schema currently has no status/start/end columns, so we just fetch by ID
    const [rows] = await db.query(
        `SELECT * FROM offers WHERE offerID = ? LIMIT 1`,
        [offerID]
    );
    const offer = rows[0] || null;

    if (offer) {
        try {
            await setCache(cacheKey, offer, 300); // 5 minutes
        } catch (err) {
            console.error('offer cache set error', err);
        }
    }

    return offer;
}

async function updateCartItems(items) {
    const hasFlash = await ensureCartItemsSchema();
    const queries = items.map(item => {
        if (hasFlash) {
            return db.query(
                `UPDATE cart_items 
         SET salePrice = ?, 
             unitPriceBefore = ?, 
             unitPriceAfter = ?, 
             lineTotalBefore = ?, 
             lineTotalAfter = ?, 
             isFlashSale = ?, 
             offerID = ?, 
             offerApplied = ?, 
             offerStatus = ? 
         WHERE cartItemID = ?`,
                [
                    item.salePrice,
                    item.unitPriceBefore,
                    item.unitPriceAfter,
                    item.lineTotalBefore,
                    item.lineTotalAfter,
                    item.isFlashSale ? 1 : 0,
                    item.offerID ?? null,
                    item.offerApplied ? 1 : 0,
                    item.offerStatus,
                    item.cartItemID
                ]
            );
        }

        return db.query(
            `UPDATE cart_items 
     SET salePrice = ?, 
         unitPriceBefore = ?, 
         unitPriceAfter = ?, 
         lineTotalBefore = ?, 
         lineTotalAfter = ?, 
         offerID = ?, 
         offerApplied = ?, 
         offerStatus = ? 
     WHERE cartItemID = ?`,
            [
                item.salePrice,
                item.unitPriceBefore,
                item.unitPriceAfter,
                item.lineTotalBefore,
                item.lineTotalAfter,
                item.offerID ?? null,
                item.offerApplied ? 1 : 0,
                item.offerStatus,
                item.cartItemID
            ]
        );
    });
    await Promise.all(queries);
}

async function resetFlashForCartItem(cartItemID, baseUnitPrice, quantity) {
    const unit = Number(baseUnitPrice);
    const line = Number((unit * quantity).toFixed(2));
    const hasFlash = await ensureCartItemsSchema();
    if (hasFlash) {
        await db.query(
            `UPDATE cart_items SET 
                isFlashSale = 0,
                salePrice = NULL,
                unitPriceBefore = ?,
                unitPriceAfter = ?,
                lineTotalBefore = ?,
                lineTotalAfter = ?,
                updatedAt = NOW()
             WHERE cartItemID = ?`,
            [unit, unit, line, line, cartItemID]
        );
    } else {
        await db.query(
            `UPDATE cart_items SET 
                salePrice = NULL,
                unitPriceBefore = ?,
                unitPriceAfter = ?,
                lineTotalBefore = ?,
                lineTotalAfter = ?,
                updatedAt = NOW()
             WHERE cartItemID = ?`,
            [unit, unit, line, line, cartItemID]
        );
    }
}

async function updateCartDetail(uid, summary) {
    console.log(uid);

    const { subtotal, total, totalDiscount, anyModifications } = summary;
    await db.query(
        `UPDATE cartDetail 
     SET subtotal=?, total=?, totalDiscount=?, modified=1 
     WHERE uid=?`,
        [subtotal, total, totalDiscount, String(uid)]
    );
}

async function setCartModified(cartID, modified) {
    await db.query(
        `UPDATE cartDetail SET modified = ?, updatedAt = NOW() WHERE cartID = ?`,
        [modified ? 1 : 0, cartID]
    );
}

// Update referBy centrally on cartDetail
async function updateCartReferBy(uid, referBy) {
    await db.query(
        `UPDATE cartDetail SET referBy = ?, updatedAt = NOW() WHERE uid = ?`,
        [referBy || null, uid]
    );
}

async function getCartSummaryFromDB(uid) {
    const [rows] = await db.query(
        `SELECT subtotal, total, totalDiscount, modified 
     FROM cartDetail 
     WHERE uid = ? LIMIT 1`,
        [uid]
    );
    return rows[0] || null;
}

// Delete cart item
async function deleteCartItem(cartItemID) {
    await db.query("DELETE FROM cart_items WHERE cartItemID = ?", [cartItemID]);
}

async function getProductByIDCombo(productID) {
    const [rows] = await db.query(
        `SELECT productID, name, featuredImage, offerID, salePrice, regularPrice, brandID 
         FROM products WHERE productID = ?`,
        [productID]
    );
    return rows[0] || null;
}

async function getVariationByID(variationID) {
    const [rows] = await db.query(
        `SELECT * FROM variations WHERE variationID = ?`,
        [variationID]
    );
    return rows[0] || null;
}

async function getVariationByIDCombo(variationID) {
    const [rows] = await db.query(
        `SELECT variationID FROM variations WHERE variationID = ?`,
        [variationID]
    );
    return rows[0] || null;
}

async function insertCartItemCombo(item) {
    const [result] = await db.query(
        `INSERT INTO cart_items 
         (cartID, uid, productID, quantity, regularPrice, salePrice, overridePrice,
          unitPriceBefore, unitPriceAfter, lineTotalBefore, lineTotalAfter, offerID, name, featuredImage, comboID, selected, brandID)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, TRUE, ?)`,
        [
            item.cartID, item.uid, item.productID, item.quantity,
            item.regularPrice, item.salePrice, item.overridePrice,
            item.unitPriceBefore, item.unitPriceAfter,
            item.lineTotalBefore, item.lineTotalAfter,
            item.offerID, item.name, item.featuredImage, item.comboID,
            item.brandID
        ]
    );
    const [inserted] = await db.query(
        `SELECT ci.*, 
                CASE WHEN ci.brandID IS NULL OR LOWER(ci.brandID) = 'inhouse' THEN 'ITHYARAA' 
                     ELSE COALESCE(NULLIF(TRIM(u.name), ''), 'ITHYARAA') 
                END AS brandName 
         FROM cart_items ci 
         LEFT JOIN users u ON ci.brandID = u.uid 
         WHERE ci.cartItemID = ?`,
        [result.insertId]
    );
    return inserted[0];
}

async function insertComboItemCombo(comboItem) {
    await db.query(
        `INSERT INTO order_combo_items 
         (comboID, productID, variationID, productName, featuredImage, variationName)
         VALUES (?,?,?,?,?,?)`,
        [
            comboItem.comboID, comboItem.productID, comboItem.variationID,
            comboItem.productName, comboItem.featuredImage, comboItem.variationName
        ]
    );
}

async function updateCartTotalsCombo(cartID) {
    // recalculate totals from cart_items
    const [rows] = await db.query(
        `SELECT SUM(lineTotalBefore) as totalBefore, SUM(lineTotalAfter) as totalAfter
         FROM cart_items WHERE cartID = ?`,
        [cartID]
    );
    const totals = rows[0] || { totalBefore: 0, totalAfter: 0 };
    await db.query(
        `UPDATE cart SET totalBefore = ?, totalAfter = ? WHERE cartID = ?`,
        [totals.totalBefore, totals.totalAfter, cartID]
    );
    return { cartID, ...totals };
}
async function getComboItems(comboID) {
    const query = `
        SELECT 
            oci.productID, 
            oci.variationID, 
            p.name, 
            p.featuredImage, 
            p.brandID,
            p.brand,
            v.variationSlug AS variationName,
            v.variationValues
        FROM order_combo_items oci
        JOIN products p ON oci.productID = p.productID
        LEFT JOIN variations v ON oci.variationID = v.variationID
        WHERE oci.comboID = ?
    `;

    const [comboItems] = await db.query(query, [comboID]);

    // Parse JSON safely for each variationValues
    const parsed = comboItems.map(item => ({
        ...item,
        variationValues: item.variationValues ? JSON.parse(item.variationValues) : []
    }));
    return await normalizeProductsBrands(parsed);
}

// Update selected status for cart items in bulk
async function bulkUnselectCartItems(cartItemIDs) {
    if (!cartItemIDs || cartItemIDs.length === 0) return;
    const placeholders = cartItemIDs.map(() => '?').join(',');
    await db.query(
        `UPDATE cart_items SET selected = FALSE WHERE cartItemID IN (${placeholders})`,
        cartItemIDs
    );
}

async function getComboItemsForMultipleCombos(comboIDs) {
    if (!comboIDs || comboIDs.length === 0) return [];
    const placeholders = comboIDs.map(() => '?').join(',');
    const query = `
        SELECT 
            oci.comboID,
            oci.productID, 
            oci.variationID, 
            p.name, 
            p.featuredImage, 
            p.status AS productStatus,
            p.description,
            p.brandID,
            p.brand,
            v.variationSlug AS variationName,
            v.variationStock
        FROM order_combo_items oci
        JOIN products p ON oci.productID = p.productID
        LEFT JOIN variations v ON oci.variationID = v.variationID
        WHERE oci.comboID IN (${placeholders})
    `;

    const [rows] = await db.query(query, comboIDs);
    return await normalizeProductsBrands(rows);
}

// Update selected status for cart items
async function updateCartItemsSelected(uid, selectedItems) {
    try {
        // First, set all items to unselected
        await db.query(
            `UPDATE cart_items SET selected = FALSE WHERE uid = ?`,
            [uid]
        );

        // Then, set specified items to selected
        if (selectedItems && selectedItems.length > 0) {
            const placeholders = selectedItems.map(() => '?').join(',');
            await db.query(
                `UPDATE cart_items SET selected = TRUE WHERE uid = ? AND cartItemID IN (${placeholders})`,
                [uid, ...selectedItems]
            );
        }

        return { success: true };
    } catch (error) {
        console.error('Error updating cart items selected status:', error);
        return { success: false, error: error.message };
    }
}

// Clear selected items for a user (used after successful order/payment)
async function clearCartByUid(uid) {
    try {
        // 1. Delete items that were selected (these are the items included in the order)
        // Note: selected = TRUE OR selected = 1 covers both boolean and integer representations
        const [deleteResult] = await db.query(
            `DELETE FROM cart_items WHERE uid = ? AND (selected = TRUE OR selected = 1)`,
            [uid]
        );
        console.log(`[Cart Model] Deleted ${deleteResult.affectedRows} selected items for uid: ${uid}`);

        // 2. Check if the cart is now empty
        const [remainingItems] = await db.query(
            `SELECT COUNT(*) as count FROM cart_items WHERE uid = ?`,
            [uid]
        );

        // 3. If cart is empty, remove the cartDetail record as well
        if (remainingItems[0].count === 0) {
            await db.query(`DELETE FROM cartDetail WHERE uid = ?`, [uid]);
            console.log(`[Cart Model] CartDetail cleared for uid: ${uid} (cart is now empty)`);
        }

        return { success: true, deletedCount: deleteResult.affectedRows };
    } catch (error) {
        console.error(`[Cart Model] Error clearing cart for uid: ${uid}:`, error);
        return { success: false, error: error.message };
    }
}

async function getBrandShippingCharges(brandIDs) {
    if (!brandIDs || brandIDs.length === 0) return new Map();
    const placeholders = brandIDs.map(() => '?').join(',');
    const [rows] = await db.query(
        `SELECT uid as brandID, COALESCE(shippingCharge, 0) as shippingCharge FROM users WHERE uid IN (${placeholders})`,
        brandIDs
    );
    const map = new Map();
    for (const row of rows) {
        map.set(row.brandID, Number(row.shippingCharge));
    }
    return map;
}

async function getCartItemWithProductType(cartItemID) {
    const [rows] = await db.query(
        `SELECT ci.*, p.type as productType 
         FROM cart_items ci 
         JOIN products p ON ci.productID = p.productID 
         WHERE ci.cartItemID = ? LIMIT 1`,
        [cartItemID]
    );
    return rows[0] || null;
}

async function getVariationStock(variationID) {
    if (!variationID) return 0;
    const [rows] = await db.query(
        `SELECT variationStock FROM variations WHERE variationID = ? LIMIT 1`,
        [variationID]
    );
    return rows[0]?.variationStock ?? 0;
}

module.exports = {
    getProductByID,
    getOrCreateCart,
    getCartItem,
    getCartItemByID,
    insertCartItem,
    updateCartItemQuantity, updateCartTotals, getCartModifiedFlag,
    getCartItems,
    getOfferByID, getActiveOfferByID,
    updateCartItems,
    updateCartDetail,
    getCartSummaryFromDB, deleteCartItem, getProductByIDCombo,
    getVariationByID,
    getVariationByIDCombo,
    insertCartItemCombo,
    insertComboItemCombo, updateCartTotalsCombo, getComboItems, getCartItemWithVariation, updateCartReferBy,
    resetFlashForCartItem, setCartModified,
    updateCartItemsSelected,
    clearCartByUid,
    getBrandShippingCharges,
    getCartItemWithProductType,
    getVariationStock,
    bulkUnselectCartItems,
    getComboItemsForMultipleCombos
};
