const db = require('../utils/dbconnect')

// models/product.model.js
const getDeletedProducts = async ({ limit, offset }) => {
    console.log('[getDeletedProducts] START', { limit, offset });

    let products, total;

    try {
        console.log('[getDeletedProducts] Executing products query...');
        const [rows] = await db.query(
            `SELECT 
              *,
                COUNT(DISTINCT v.variationID) as variationCount
             FROM products p
             LEFT JOIN variations v 
                ON v.productID = p.productID 
                AND v.isDeleted = 1
             WHERE p.isDeleted = 1
             GROUP BY p.productID
             ORDER BY p.deletedAt DESC
             LIMIT ? OFFSET ?`,
            [limit, offset]
        );
        products = rows;
        console.log('[getDeletedProducts] Products query OK', {
            rowsFetched: products.length,
            firstRow: products[0] ?? null,
            lastRow: products[products.length - 1] ?? null
        });
    } catch (err) {
        console.error('[getDeletedProducts] Products query FAILED', {
            message: err.message,
            sql: err.sql ?? null,
            params: { limit, offset }
        });
        throw err;
    }

    try {
        console.log('[getDeletedProducts] Executing count query...');
        const [[countRow]] = await db.query(
            `SELECT COUNT(*) as total FROM products WHERE isDeleted = 1`
        );
        total = countRow.total;
        console.log('[getDeletedProducts] Count query OK', { total });
    } catch (err) {
        console.error('[getDeletedProducts] Count query FAILED', {
            message: err.message,
            sql: err.sql ?? null
        });
        throw err;
    }

    console.log('[getDeletedProducts] END', {
        total,
        limit,
        offset,
        currentPage: Math.floor(offset / limit) + 1,
        totalPages: Math.ceil(total / limit),
        rowsReturned: products.length
    });

    return { products, total };
};

// ─────────────────────────────────────────────
// Query builder (used by service pagination)
// NOTE: filters array must be built internally
// from validated/whitelisted keys only —
// never pass raw req.query keys into this.
// ─────────────────────────────────────────────
const getFilteredProductQuery = (filters, values) => {
    const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    const baseQuery = `SELECT * FROM products ${whereClause} ORDER BY createdAt DESC`;
    const countQuery = `SELECT COUNT(*) AS total FROM products ${whereClause}`;
    return { baseQuery, countQuery, values };
};

// ─────────────────────────────────────────────
// Upload Product
// ─────────────────────────────────────────────
const uploadProduct = async ({
    name,
    description,
    regularPrice,
    salePrice,
    discountType,
    discountValue,
    type,
    status,
    offerId,
    overridePrice,
    tab1,
    tab2,
    tab3,
    productID,
    sectionid,
    featuredImage,
    attributes,
    categories,
    brandName,
    galleryImage,
    brandID,
    custom_inputs,
    dressTypes,
    allowCustomerImageUpload,
    sizeChartUrl
}) => {
    const query = `
        INSERT INTO products (
            name,
            description,
            regularPrice,
            salePrice,
            discountType,
            discountValue,
            type,
            status,
            offerID,
            overridePrice,
            tab1,
            tab2,
            tab3,
            productID,
            sectionid,
            featuredImage,
            productAttributes,
            categories,
            brand,
            galleryImage,
            brandID,
            custom_inputs,
            dressTypes,
            allowCustomerImageUpload,
            sizeChartUrl
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
        name,
        description,
        regularPrice,
        salePrice,
        discountType,
        discountValue,
        type,
        status || 'In Stock',
        offerId ?? null,
        overridePrice ?? null,
        tab1,
        tab2,
        tab3,
        productID,
        sectionid ?? null,
        JSON.stringify(featuredImage),
        attributes != null ? JSON.stringify(attributes) : null,
        categories != null ? JSON.stringify(categories) : null,
        brandName ?? null,
        JSON.stringify(galleryImage),
        brandID ?? null,
        custom_inputs != null ? JSON.stringify(custom_inputs) : null,
        dressTypes != null ? JSON.stringify(dressTypes) : null,
        allowCustomerImageUpload === true || allowCustomerImageUpload === 1 ? 1 : 0,
        sizeChartUrl ?? null,
    ];

    try {
        const [result] = await db.query(query, values);
        return {
            success: true,
            message: 'Product inserted successfully',
            insertedId: result.insertId
        };
    } catch (error) {
        console.error('Error inserting product:', error);
        return {
            success: false,
            message: 'Failed to insert product',
            error: error.message
        };
    }
};

// ─────────────────────────────────────────────
// Edit Product
// FIX: replaced || null with ?? null so that
// falsy-but-valid values (0, false, "") are not
// incorrectly coerced to null
// ─────────────────────────────────────────────
const editProductModel = async (product) => {
    const {
        name, description, regularPrice, salePrice, discountType, discountValue,
        type, status, offerID, overridePrice, tab1, tab2, tab3,
        productID, featuredImage, attributes, categories, brand, galleryImage,
        custom_inputs, dressTypes, allowCustomerImageUpload,
        sectionid, brandID, sizeChartUrl
    } = product;

    const query = `
        UPDATE products SET
            name = ?,
            description = ?,
            regularPrice = ?,
            salePrice = ?,
            discountType = ?,
            discountValue = ?,
            type = ?,
            status = ?,
            offerID = ?,
            overridePrice = ?,
            tab1 = ?,
            tab2 = ?,
            tab3 = ?,
            sectionid = ?,
            featuredImage = ?,
            productAttributes = ?,
            categories = ?,
            brand = ?,
            galleryImage = ?,
            custom_inputs = ?,
            dressTypes = ?,
            allowCustomerImageUpload = ?,
            sizeChartUrl = ?,
            brandID = ?
        WHERE productID = ?
    `;

    const values = [
        name,
        description,
        regularPrice,
        salePrice,
        discountType,
        discountValue,
        type,
        status || 'In Stock',
        offerID ?? null,       // FIX: was || null (would null out offerID = 0)
        overridePrice ?? null, // FIX: was || null (would null out overridePrice = 0 or false)
        tab1,
        tab2,
        tab3,
        sectionid ?? null,
        JSON.stringify(featuredImage),
        attributes ? JSON.stringify(attributes) : null,
        categories ? JSON.stringify(categories) : null,
        brand ?? null,
        JSON.stringify(galleryImage),
        custom_inputs ? JSON.stringify(custom_inputs) : null,
        dressTypes ? JSON.stringify(dressTypes) : null,
        allowCustomerImageUpload === true || allowCustomerImageUpload === 1 ? 1 : 0,
        sizeChartUrl ?? null,
        brandID ?? null,
        productID,
    ];

    try {
        await db.query(query, values);
        return { success: true, message: 'Product updated successfully' };
    } catch (error) {
        console.error('Error updating product:', error);
        return { success: false, message: 'Failed to update product', error: error.message };
    }
};

// ─────────────────────────────────────────────
// Attributes
// ─────────────────────────────────────────────
const deleteAttributesByProductID = async (productID) => {
    return db.query(`DELETE FROM attributes WHERE productID = ?`, [productID]);
};

// ─────────────────────────────────────────────
// Variations — Upload
// ─────────────────────────────────────────────
const uploadVariations = async ({
    variationName,
    variationSlug,
    variationID,
    variationPrice,
    variationStock,
    variationValues,
    productID,
    variationSalePrice
}) => {
    const query = `
        INSERT INTO variations (
            variationName,
            variationSlug,
            variationID,
            variationPrice,
            variationStock,
            variationValues,
            productID,
            variationSalePrice
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    try {
        const [result] = await db.query(query, [
            variationName,
            variationSlug,
            variationID,
            variationPrice,
            variationStock,
            JSON.stringify(variationValues),
            productID,
            variationSalePrice
        ]);
        return {
            success: true,
            message: 'Variation inserted successfully',
            insertedId: result.insertId
        };
    } catch (error) {
        console.error('Error inserting variation:', error);
        return {
            success: false,
            message: 'Failed to insert variation',
            error: error.message
        };
    }
};

// ─────────────────────────────────────────────
// Variations — Update
// ─────────────────────────────────────────────
const updateVariation = async ({
    variationName,
    variationSlug,
    variationID,
    variationPrice,
    variationStock,
    variationValues,
    productID,
    variationSalePrice
}) => {
    const query = `
        UPDATE variations SET
            variationName = ?,
            variationPrice = ?,
            variationStock = ?,
            variationValues = ?,
            variationSalePrice = ?
        WHERE variationID = ? AND productID = ?
    `;

    try {
        const [result] = await db.query(query, [
            variationName,
            variationPrice,
            variationStock,
            JSON.stringify(variationValues),
            variationSalePrice,
            variationID,
            productID
        ]);
        return {
            success: true,
            message: 'Variation updated successfully',
            affectedRows: result.affectedRows
        };
    } catch (error) {
        console.error('Error updating variation:', error);
        return {
            success: false,
            message: 'Failed to update variation',
            error: error.message
        };
    }
};

// ─────────────────────────────────────────────
// Variations — Read
// ─────────────────────────────────────────────
const getVariationsByProductID = async (productID) => {
    try {
        const [rows] = await db.query(
            `SELECT * FROM variations WHERE productID = ?`,
            [productID]
        );
        return rows.map(v => {
            try {
                return {
                    ...v,
                    variationValues: typeof v.variationValues === 'string'
                        ? JSON.parse(v.variationValues)
                        : v.variationValues
                };
            } catch {
                return { ...v, variationValues: v.variationValues };
            }
        });
    } catch (error) {
        console.error('Error fetching variations:', error);
        throw error;
    }
};

const getVariationBySlug = async (productID, variationSlug) => {
    try {
        const [rows] = await db.query(
            `SELECT * FROM variations WHERE productID = ? AND variationSlug = ? LIMIT 1`,
            [productID, variationSlug]
        );
        if (rows.length === 0) return null;
        const variation = rows[0];
        try {
            variation.variationValues = typeof variation.variationValues === 'string'
                ? JSON.parse(variation.variationValues)
                : variation.variationValues;
        } catch { /* keep as-is */ }
        return variation;
    } catch (error) {
        console.error('Error fetching variation by slug:', error);
        throw error;
    }
};

// ─────────────────────────────────────────────
// Variations — Delete
// ─────────────────────────────────────────────
const deleteVariationByID = async (variationID) => {
    try {
        const [result] = await db.query(
            `DELETE FROM variations WHERE variationID = ?`,
            [variationID]
        );
        return { success: true, affectedRows: result.affectedRows };
    } catch (error) {
        console.error('Error deleting variation:', error);
        return { success: false, error: error.message };
    }
};

const deleteVariationsByProductID = async (productID) => {
    return db.query(`DELETE FROM variations WHERE productID = ?`, [productID]);
};

// ─────────────────────────────────────────────
// Variations — Existence Check
// ─────────────────────────────────────────────
const checkIfVariationIDExists = async (variationID) => {
    const [rows] = await db.query(
        'SELECT variationID FROM variations WHERE variationID = ?',
        [variationID]
    );
    return rows.length > 0;
};

// ─────────────────────────────────────────────
// Products — Read
// ─────────────────────────────────────────────
const getProductWithVariations = async (productID) => {
    const [productRows] = await db.query(
        `SELECT p.*, u.shippingCharge AS brandShippingCharge, u.name AS joinedBrandName
         FROM products p
         LEFT JOIN users u ON p.brandID = u.uid
         WHERE (p.productID = ? OR p.slug = ?) LIMIT 1`,
        [productID, productID]
    );
    if (productRows.length === 0) return null;

    const product = productRows[0];
    const [variationRows] = await db.query(
        `SELECT * FROM variations WHERE productID = ?`,
        [product.productID]
    );
    product.variations = variationRows;
    return product;
};

const getProductByID = async (productID) => {
    try {
        const [rows] = await db.query(
            `SELECT p.*, u.shippingCharge AS brandShippingCharge, u.name AS joinedBrandName
             FROM products p
             LEFT JOIN users u ON p.brandID = u.uid
             WHERE (p.productID = ? OR p.slug = ?) LIMIT 1`,
            [productID, productID]
        );
        if (!rows || rows.length === 0) return null;
        return rows[0];
    } catch (error) {
        console.error('Error fetching product by ID:', error);
        throw error;
    }
};

// ─────────────────────────────────────────────
// Products — Delete
// ─────────────────────────────────────────────
const deleteProduct = async (productID) => {
    try {
        const [productRows] = await db.query(
            `SELECT productID FROM products WHERE productID = ?`,
            [productID]
        );
        if (productRows.length === 0) {
            return {
                success: false,
                error: 'Product not found'
            };
        }

        const [orderRows] = await db.query(
            `SELECT COUNT(*) as count FROM order_items WHERE productID = ?`,
            [productID]
        );

        // Always clean up cart, wishlist, and combo items regardless of delete type
        await Promise.all([
            db.query(`DELETE FROM cart_items WHERE productID = ?`, [productID]),
            db.query(`DELETE FROM wishlist_items WHERE productID = ?`, [productID]),
            db.query(`DELETE FROM make_combo_items WHERE productID = ?`, [productID]),
        ]);

        // If product was ordered before → soft delete
        if (orderRows[0].count > 0) {
            await Promise.all([
                db.query(
                    `UPDATE products SET isDeleted = 1, deletedAt = NOW() WHERE productID = ?`,
                    [productID]
                ),
                db.query(
                    `UPDATE variations SET isDeleted = 1, deletedAt = NOW() WHERE productID = ?`,
                    [productID]
                ),
            ]);
            return {
                success: true,
                type: 'soft_delete',
                message: 'Product soft deleted and removed from cart, wishlist, and combos'
            };
        }

        // No orders → full delete
        await deleteVariationsByProductID(productID);
        const [result] = await db.query(
            `DELETE FROM products WHERE productID = ?`,
            [productID]
        );
        return {
            success: result.affectedRows > 0,
            type: 'hard_delete',
            affectedRows: result.affectedRows
        };
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }
};
const bulkUploadVariations = async (variationsArray) => {
    if (!Array.isArray(variationsArray) || variationsArray.length === 0) {
        return { success: false, message: 'No variations provided' };
    }

    // Build a single INSERT with multiple value tuples
    // e.g. INSERT INTO variations (...) VALUES (?,?,?,...), (?,?,?,...)
    const placeholderRow = '(?, ?, ?, ?, ?, ?, ?, ?)';
    const placeholders = variationsArray.map(() => placeholderRow).join(', ');

    const query = `
        INSERT INTO variations (
            variationName,
            variationSlug,
            variationID,
            variationPrice,
            variationStock,
            variationValues,
            productID,
            variationSalePrice
        ) VALUES ${placeholders}
    `;

    // Flatten all variation values into a single array
    const values = variationsArray.flatMap(v => [
        v.variationName,
        v.variationSlug,
        v.variationID,
        v.variationPrice,
        v.variationStock,
        JSON.stringify(v.variationValues),
        v.productID,
        v.variationSalePrice ?? null,
    ]);

    try {
        const [result] = await db.query(query, values);
        return {
            success: true,
            message: `${variationsArray.length} variation(s) inserted successfully`,
            affectedRows: result.affectedRows
        };
    } catch (error) {
        console.error('Error bulk inserting variations:', error);
        return {
            success: false,
            message: 'Failed to bulk insert variations',
            error: error.message
        };
    }
};

// ─────────────────────────────────────────────
// Reordering Methods
// ─────────────────────────────────────────────
const getProductsForReorder = async ({ search, categoryID, brandID } = {}) => {
    let query = `
        SELECT productID, name, regularPrice, salePrice,
               featuredImage, brand, brandID, categories, type, discountType,
               COALESCE(displayOrder, 0) as displayOrder,
               createdAt, status
        FROM products
        WHERE (isDeleted = 0 OR isDeleted IS NULL)
    `;
    const params = [];

    if (search && search.trim()) {
        query += ` AND (name LIKE ? OR productID LIKE ?)`;
        params.push(`%${search.trim()}%`, `%${search.trim()}%`);
    }

    if (categoryID) {
        query += ` AND (JSON_CONTAINS(categories, JSON_OBJECT('categoryID', ?)) OR JSON_CONTAINS(categories, JSON_OBJECT('categoryID', CAST(? AS CHAR))))`;
        params.push(categoryID, categoryID);
    }

    if (brandID) {
        query += ` AND (brandID = ? OR brand = ?)`;
        params.push(brandID, brandID);
    }

    query += ` ORDER BY CASE WHEN COALESCE(displayOrder, 0) > 0 THEN 0 ELSE 1 END ASC, displayOrder ASC, createdAt DESC`;

    const [rows] = await db.query(query, params);
    return rows;
};

const bulkUpdateProductDisplayOrder = async (reorderedItems) => {
    // reorderedItems: [{ productID, displayOrder }]
    if (!Array.isArray(reorderedItems) || reorderedItems.length === 0) {
        return { success: false, message: 'Invalid reorder items' };
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        for (const item of reorderedItems) {
            const orderVal = item.displayOrder !== undefined ? parseInt(item.displayOrder, 10) : 0;
            await connection.query(
                `UPDATE products SET displayOrder = ? WHERE productID = ?`,
                [orderVal, item.productID]
            );
        }

        await connection.commit();
        return { success: true, message: 'Products reordered successfully' };
    } catch (error) {
        await connection.rollback();
        console.error('Error bulk updating product display order:', error);
        throw error;
    } finally {
        connection.release();
    }
};

// ─────────────────────────────────────────────
// Brand Reordering Methods
// ─────────────────────────────────────────────
let isBrandDisplayOrderChecked = false;
const ensureBrandDisplayOrderColumn = async () => {
    if (isBrandDisplayOrderChecked) return;
    try {
        const [columns] = await db.query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
             WHERE TABLE_SCHEMA = DATABASE() 
               AND TABLE_NAME = 'products' 
               AND COLUMN_NAME = 'brandDisplayOrder'`
        );

        if (columns.length === 0) {
            console.log('[Migration] Auto-adding brandDisplayOrder column to products...');
            await db.query(`ALTER TABLE products ADD COLUMN brandDisplayOrder INT DEFAULT 0`);
            try {
                await db.query(`ALTER TABLE products ADD INDEX idx_products_brand_display_order (brandID, brandDisplayOrder)`);
            } catch (_) {}
            console.log('[Migration] brandDisplayOrder column auto-added.');
        }
        isBrandDisplayOrderChecked = true;
    } catch (e) {
        // If DB query fails (e.g. offline/mock), don't block
        console.error('ensureBrandDisplayOrderColumn notice:', e.message);
    }
};

let isPerformanceIndexesChecked = false;
const ensureProductPerformanceIndexes = async () => {
    if (isPerformanceIndexesChecked) return;
    try {
        const [existingIndexes] = await db.query(`SHOW INDEX FROM products`);
        const indexNames = new Set(existingIndexes.map(r => r.Key_name));

        if (!indexNames.has('idx_products_isDeleted')) {
            try { await db.query(`ALTER TABLE products ADD INDEX idx_products_isDeleted (isDeleted)`); } catch (_) {}
        }
        if (!indexNames.has('idx_products_salePrice')) {
            try { await db.query(`ALTER TABLE products ADD INDEX idx_products_salePrice (salePrice)`); } catch (_) {}
        }
        if (!indexNames.has('idx_products_createdAt')) {
            try { await db.query(`ALTER TABLE products ADD INDEX idx_products_createdAt (createdAt)`); } catch (_) {}
        }
        if (!indexNames.has('idx_products_status')) {
            try { await db.query(`ALTER TABLE products ADD INDEX idx_products_status (status(32))`); } catch (_) {}
        }
        if (!indexNames.has('idx_products_displayOrder')) {
            try { await db.query(`ALTER TABLE products ADD INDEX idx_products_displayOrder (displayOrder)`); } catch (_) {}
        }
        isPerformanceIndexesChecked = true;
    } catch (e) {
        // If DB query fails (e.g. offline/mock), don't block
        console.error('ensureProductPerformanceIndexes notice:', e.message);
    }
};

const getBrandProductsForReorder = async ({ brandID, brandName, search, categoryID } = {}) => {
    await ensureBrandDisplayOrderColumn();
    let query = `
        SELECT productID, name, regularPrice, salePrice,
               featuredImage, brand, brandID, categories, type, discountType,
               COALESCE(brandDisplayOrder, 0) as brandDisplayOrder,
               COALESCE(brandDisplayOrder, COALESCE(displayOrder, 0)) as displayOrder,
               createdAt, status
        FROM products
        WHERE (isDeleted = 0 OR isDeleted IS NULL)
          AND (brandID = ? OR brand = ?)
    `;
    const params = [brandID, brandName || brandID];

    if (search && search.trim()) {
        query += ` AND (name LIKE ? OR productID LIKE ?)`;
        params.push(`%${search.trim()}%`, `%${search.trim()}%`);
    }

    if (categoryID) {
        query += ` AND (JSON_CONTAINS(categories, JSON_OBJECT('categoryID', ?)) OR JSON_CONTAINS(categories, JSON_OBJECT('categoryID', CAST(? AS CHAR))))`;
        params.push(categoryID, categoryID);
    }

    query += ` ORDER BY CASE WHEN COALESCE(brandDisplayOrder, 0) > 0 THEN 0 WHEN COALESCE(displayOrder, 0) > 0 THEN 1 ELSE 2 END ASC, CASE WHEN COALESCE(brandDisplayOrder, 0) > 0 THEN brandDisplayOrder ELSE displayOrder END ASC, createdAt DESC`;

    const [rows] = await db.query(query, params);
    return rows;
};

const bulkUpdateBrandProductDisplayOrder = async (brandID, reorderedItems) => {
    // reorderedItems: [{ productID, displayOrder }]
    if (!Array.isArray(reorderedItems) || reorderedItems.length === 0) {
        return { success: false, message: 'Invalid reorder items' };
    }

    await ensureBrandDisplayOrderColumn();

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        for (const item of reorderedItems) {
            const orderVal = item.displayOrder !== undefined ? parseInt(item.displayOrder, 10) : 0;
            await connection.query(
                `UPDATE products 
                 SET brandDisplayOrder = ? 
                 WHERE productID = ? AND (brandID = ? OR brand = ?)`,
                [orderVal, item.productID, brandID, brandID]
            );
        }

        await connection.commit();
        return { success: true, message: 'Brand products reordered successfully' };
    } catch (error) {
        await connection.rollback();
        console.error('Error bulk updating brand product display order:', error);
        throw error;
    } finally {
        connection.release();
    }
};

// ─────────────────────────────────────────────
// Exports
// ─────────────────────────────────────────────
module.exports = {
    getFilteredProductQuery,
    uploadProduct,
    editProductModel,
    deleteAttributesByProductID,
    uploadVariations,
    updateVariation,
    getVariationsByProductID,
    getVariationBySlug,
    deleteVariationByID,
    deleteVariationsByProductID,
    checkIfVariationIDExists,
    bulkUploadVariations,
    getProductWithVariations,
    getProductByID,
    deleteProduct,
    getDeletedProducts,
    getProductsForReorder,
    bulkUpdateProductDisplayOrder,
    getBrandProductsForReorder,
    bulkUpdateBrandProductDisplayOrder,
    ensureBrandDisplayOrderColumn,
    ensureProductPerformanceIndexes
};