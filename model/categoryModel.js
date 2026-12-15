const db = require('../utils/dbconnect');
const { normalizeProductsBrands } = require('../utils/brandHelper');

const insertCategory = async ({ categoryName, featuredImage, count, categoryBanner, slug, isFeatured }) => {
    const [[maxRow]] = await db.query('SELECT MAX(`order`) as maxOrder FROM categories');
    const nextOrder = (maxRow?.maxOrder || 0) + 1;
    const query = `
        INSERT INTO categories (categoryName, featuredImage, count, categoryBanner, slug, isFeatured, \`order\`)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const [result] = await db.query(query, [categoryName, featuredImage, count, categoryBanner, slug, isFeatured || 0, nextOrder]);
    return result.insertId;
};

const getFilteredCategories = async ({ filters, page, limit }) => {
    const values = [];
    let whereClause = '';

    // Optional filters
    if (filters.categoryName) {
        whereClause += 'WHERE categoryName LIKE ? ';
        values.push(`%${filters.categoryName}%`);
    }

    let limitClause = '';
    if (limit && limit > 0) {
        const offset = (page - 1) * limit;
        limitClause = 'LIMIT ? OFFSET ?';
        values.push(limit, offset);
    }

    // Query for data ordered by `order` ASC
    const dataQuery = `
        SELECT * FROM categories 
        ${whereClause}
        ORDER BY \`order\` ASC, createdOn DESC
        ${limitClause}
    `;
    const [data] = await db.query(dataQuery, values);

    return {
        data
    };
};

const getCategoryByID = async (categoryID) => {
    const [rows] = await db.query(
        'SELECT * FROM categories WHERE categoryID = ?',
        [categoryID]
    );
    return rows[0] || null;
};

const updateCategoryByID = async ({
    categoryID,
    categoryName,
    slug,
    featuredImage,
    categoryBanner,
    isFeatured
}) => {
    const [result] = await db.query(
        `
        UPDATE categories
        SET 
            categoryName = ?, 
            slug = ?, 
            featuredImage = ?, 
            categoryBanner = ?,
            isFeatured = ?
        WHERE categoryID = ?
        `,
        [categoryName, slug, featuredImage, categoryBanner, isFeatured || 0, categoryID]
    );

    return result.affectedRows > 0;
};

const deleteCategoryByID = async (categoryID) => {
    const [result] = await db.query(
        'DELETE FROM categories WHERE categoryID = ?',
        [categoryID]
    );
    return result.affectedRows > 0;
};

const removeCategoryFromProducts = async (categoryID) => {
    // Find all products that contain this category
    const [products] = await db.query(
        `SELECT productID, categories FROM products 
         WHERE JSON_CONTAINS(categories, JSON_OBJECT('categoryID', ?))`,
        [categoryID]
    );

    let updatedCount = 0;

    // Update each product to remove the category
    for (const product of products) {
        try {
            let categories = [];
            if (product.categories) {
                // Parse JSON if it's a string
                categories = typeof product.categories === 'string'
                    ? JSON.parse(product.categories)
                    : product.categories;
            }

            // Filter out the category with matching categoryID (normalize both to numbers for comparison)
            const categoryIDNum = Number(categoryID);
            const updatedCategories = categories.filter(
                cat => Number(cat.categoryID) !== categoryIDNum
            );

            // Update the product with the filtered categories
            await db.query(
                'UPDATE products SET categories = ? WHERE productID = ?',
                [JSON.stringify(updatedCategories), product.productID]
            );
            updatedCount++;
        } catch (error) {
            console.error(`Error updating product ${product.productID}:`, error);
        }
    }

    return updatedCount;
};

const getFeaturedCategories = async () => {
    const query = `
        SELECT * FROM categories 
        WHERE isFeatured = 1 
        ORDER BY featuredOrder ASC, createdOn DESC
    `;
    const [rows] = await db.query(query);
    return rows;
};

const bulkSetFeatured = async (categoryIDs, isFeatured) => {
    if (!categoryIDs || categoryIDs.length === 0) return 0;
    const query = `
        UPDATE categories 
        SET isFeatured = ? 
        WHERE categoryID IN (?)
    `;
    const [result] = await db.query(query, [isFeatured ? 1 : 0, categoryIDs]);
    return result.affectedRows;
};

const updateFeaturedOrder = async (reorderedItems) => {
    // reorderedItems is an array of { categoryID, featuredOrder }
    for (const item of reorderedItems) {
        await db.query(
            'UPDATE categories SET featuredOrder = ? WHERE categoryID = ?',
            [item.featuredOrder, item.categoryID]
        );
    }
    return true;
};

const updateCategoryOrder = async (reorderedItems) => {
    // reorderedItems is an array of { categoryID, order }
    for (const item of reorderedItems) {
        const orderVal = item.order !== undefined ? item.order : item.sortOrder;
        await db.query(
            'UPDATE categories SET `order` = ? WHERE categoryID = ?',
            [orderVal, item.categoryID]
        );
    }
    return true;
};

const getBrandsByCategoryID = async (categoryID) => {
    const catIDStr = String(categoryID);
    const queryExternal = `
        SELECT DISTINCT 
            u.uid, 
            u.username, 
            u.emailID,
            u.name, 
            u.profilePhoto, 
            u.verifiedEmail
        FROM users u
        JOIN products p ON (
            p.brandID = u.uid 
            OR p.brand = u.uid 
            OR (p.brand COLLATE utf8mb4_general_ci = u.name COLLATE utf8mb4_general_ci)
            OR (p.brand COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
            OR (p.brandID COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
        )
        WHERE (LOWER(CAST(u.role AS CHAR)) = 'brand' OR u.role IS NULL)
          AND (p.isDeleted = 0 OR p.isDeleted IS NULL)
          AND (p.status != 'inactive' OR p.status IS NULL)
          AND (
            JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', CAST(? AS UNSIGNED)))
            OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', CAST(? AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_QUOTE(CAST(? AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_ARRAY(CAST(? AS CHAR)))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":', ?, '%'))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":"', ?, '"%'))
          )
        ORDER BY u.name ASC
    `;

    const queryInHouse = `
        SELECT COUNT(*) as inhouseCount
        FROM products p
        LEFT JOIN users u ON (
            p.brandID = u.uid 
            OR p.brand = u.uid 
            OR (p.brand COLLATE utf8mb4_general_ci = u.name COLLATE utf8mb4_general_ci)
            OR (p.brand COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
            OR (p.brandID COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
        )
        WHERE (p.isDeleted = 0 OR p.isDeleted IS NULL)
          AND (p.status != 'inactive' OR p.status IS NULL)
          AND (
            p.brandID IS NULL 
            OR TRIM(p.brandID) = '' 
            OR p.brand IS NULL 
            OR TRIM(p.brand) = ''
            OR LOWER(CAST(p.brand AS CHAR)) IN ('ithyaraa', 'inhouse', 'in house')
            OR LOWER(CAST(p.brandID AS CHAR)) IN ('ithyaraa', 'inhouse', 'in house')
            OR u.uid IS NULL
          )
          AND (
            JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', CAST(? AS UNSIGNED)))
            OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', CAST(? AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_QUOTE(CAST(? AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_ARRAY(CAST(? AS CHAR)))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":', ?, '%'))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":"', ?, '"%'))
          )
    `;

    const [rowsExternal] = await db.query(queryExternal, [catIDStr, catIDStr, catIDStr, catIDStr, catIDStr, catIDStr]);
    const [[{ inhouseCount }]] = await db.query(queryInHouse, [catIDStr, catIDStr, catIDStr, catIDStr, catIDStr, catIDStr]);

    const brands = rowsExternal ? [...rowsExternal] : [];

    if (inhouseCount > 0) {
        const [ithyaraaUserRows] = await db.query(
            `SELECT uid, username, emailID, name, profilePhoto, verifiedEmail 
             FROM users 
             WHERE (LOWER(CAST(username AS CHAR)) = 'ithyaraa' OR LOWER(CAST(name AS CHAR)) = 'ithyaraa')
             LIMIT 1`
        );

        const ithyaraaBrandObj = (ithyaraaUserRows && ithyaraaUserRows.length > 0) ? {
            uid: ithyaraaUserRows[0].uid || "ithyaraa-inhouse",
            username: ithyaraaUserRows[0].username || "ithyaraa",
            emailID: ithyaraaUserRows[0].emailID || "support@ithyaraa.com",
            name: ithyaraaUserRows[0].name || "Ithyaraa",
            profilePhoto: ithyaraaUserRows[0].profilePhoto || "/ithyaraa-logo.png",
            verifiedEmail: ithyaraaUserRows[0].verifiedEmail ?? 1
        } : {
            uid: "ithyaraa-inhouse",
            username: "ithyaraa",
            emailID: "support@ithyaraa.com",
            name: "Ithyaraa",
            profilePhoto: "/ithyaraa-logo.png",
            verifiedEmail: 1
        };

        const exists = brands.some(b => 
            b.uid === ithyaraaBrandObj.uid || 
            b.username?.toLowerCase() === 'ithyaraa' || 
            b.name?.toLowerCase() === 'ithyaraa'
        );

        if (!exists) {
            brands.unshift(ithyaraaBrandObj);
        }
    }

    return brands;
};

const getAllCategoriesBrandsMap = async () => {
    return getMegamenuCategoriesBrands();
};

let isMegamenuProductsChecked = false;
const ensureMegamenuProductsColumn = async () => {
    if (isMegamenuProductsChecked) return;
    try {
        const [columns] = await db.query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
             WHERE TABLE_SCHEMA = DATABASE() 
               AND TABLE_NAME = 'categories' 
               AND COLUMN_NAME = 'megamenuProducts'`
        );
        if (columns.length === 0) {
            console.log('[Migration] Auto-adding megamenuProducts column to categories...');
            await db.query(`ALTER TABLE categories ADD COLUMN megamenuProducts JSON DEFAULT NULL`);
            console.log('[Migration] megamenuProducts column auto-added.');
        }
        isMegamenuProductsChecked = true;
    } catch (e) {
        console.error('ensureMegamenuProductsColumn notice:', e.message);
    }
};

const updateCategoryMegamenuProducts = async (categoryID, productIDs) => {
    await ensureMegamenuProductsColumn();
    const jsonStr = JSON.stringify(Array.isArray(productIDs) ? productIDs : []);
    await db.query(
        `UPDATE categories SET megamenuProducts = ? WHERE categoryID = ?`,
        [jsonStr, categoryID]
    );
    return { success: true, message: 'Category megamenu products updated' };
};

const getCategoryMegamenuProducts = async (categoryID) => {
    await ensureMegamenuProductsColumn();
    const [[category]] = await db.query(
        `SELECT categoryID, categoryName, megamenuProducts FROM categories WHERE categoryID = ?`,
        [categoryID]
    );
    if (!category) return null;

    let productIDs = [];
    if (category.megamenuProducts) {
        try {
            productIDs = typeof category.megamenuProducts === 'string'
                ? JSON.parse(category.megamenuProducts)
                : category.megamenuProducts;
        } catch (e) {
            productIDs = [];
        }
    }

    let products = [];
    if (Array.isArray(productIDs) && productIDs.length > 0) {
        const [rows] = await db.query(
            `SELECT productID, name, slug, regularPrice, salePrice, featuredImage, brand, brandID, status
             FROM products
             WHERE productID IN (?)
               AND (isDeleted = 0 OR isDeleted IS NULL)`,
            [productIDs]
        );
        // Retain selected order
        const mapById = new Map(rows.map(r => [String(r.productID), r]));
        products = productIDs.map(id => mapById.get(String(id))).filter(Boolean);
    }

    return {
        categoryID: category.categoryID,
        categoryName: category.categoryName,
        productIDs,
        products
    };
};

const getMegamenuCategoriesBrands = async () => {
    await ensureMegamenuProductsColumn();

    const queryExternal = `
        SELECT DISTINCT 
            c.categoryID,
            u.uid, 
            u.username, 
            u.emailID,
            u.name, 
            u.profilePhoto, 
            u.verifiedEmail
        FROM categories c
        JOIN products p ON (
            JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', c.categoryID))
            OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', CAST(c.categoryID AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_QUOTE(CAST(c.categoryID AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_ARRAY(c.categoryID))
            OR JSON_CONTAINS(p.categories, JSON_ARRAY(CAST(c.categoryID AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryName', c.categoryName))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":', c.categoryID, '%'))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":"', c.categoryID, '"%'))
            OR (LOWER(CAST(p.categories AS CHAR)) COLLATE utf8mb4_general_ci LIKE CONCAT('%"', LOWER(CAST(c.categoryName AS CHAR)) COLLATE utf8mb4_general_ci, '"%'))
        )
        JOIN users u ON (
            p.brandID = u.uid 
            OR p.brand = u.uid 
            OR (p.brand COLLATE utf8mb4_general_ci = u.name COLLATE utf8mb4_general_ci)
            OR (p.brand COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
            OR (p.brandID COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
        )
        WHERE (LOWER(CAST(u.role AS CHAR)) = 'brand' OR u.role IS NULL)
          AND (p.isDeleted = 0 OR p.isDeleted IS NULL)
          AND (p.status != 'inactive' OR p.status IS NULL)
        ORDER BY c.categoryID ASC, u.name ASC
    `;

    const queryInHouseCategories = `
        SELECT DISTINCT 
            c.categoryID
        FROM categories c
        JOIN products p ON (
            JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', c.categoryID))
            OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', CAST(c.categoryID AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_QUOTE(CAST(c.categoryID AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_ARRAY(c.categoryID))
            OR JSON_CONTAINS(p.categories, JSON_ARRAY(CAST(c.categoryID AS CHAR)))
            OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryName', c.categoryName))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":', c.categoryID, '%'))
            OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":"', c.categoryID, '"%'))
            OR (LOWER(CAST(p.categories AS CHAR)) COLLATE utf8mb4_general_ci LIKE CONCAT('%"', LOWER(CAST(c.categoryName AS CHAR)) COLLATE utf8mb4_general_ci, '"%'))
        )
        LEFT JOIN users u ON (
            p.brandID = u.uid 
            OR p.brand = u.uid 
            OR (p.brand COLLATE utf8mb4_general_ci = u.name COLLATE utf8mb4_general_ci)
            OR (p.brand COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
            OR (p.brandID COLLATE utf8mb4_general_ci = u.username COLLATE utf8mb4_general_ci)
        )
        WHERE (p.isDeleted = 0 OR p.isDeleted IS NULL)
          AND (p.status != 'inactive' OR p.status IS NULL)
          AND (
            p.brandID IS NULL 
            OR TRIM(p.brandID) = '' 
            OR p.brand IS NULL 
            OR TRIM(p.brand) = ''
            OR LOWER(CAST(p.brand AS CHAR)) IN ('ithyaraa', 'inhouse', 'in house')
            OR LOWER(CAST(p.brandID AS CHAR)) IN ('ithyaraa', 'inhouse', 'in house')
            OR u.uid IS NULL
          )
    `;

    const [ithyaraaUserRows] = await db.query(
        `SELECT uid, username, emailID, name, profilePhoto, verifiedEmail 
         FROM users 
         WHERE (LOWER(CAST(username AS CHAR)) = 'ithyaraa' OR LOWER(CAST(name AS CHAR)) = 'ithyaraa')
         LIMIT 1`
    );

    const ithyaraaBrandObj = (ithyaraaUserRows && ithyaraaUserRows.length > 0) ? {
        uid: ithyaraaUserRows[0].uid || "ithyaraa-inhouse",
        username: ithyaraaUserRows[0].username || "ithyaraa",
        emailID: ithyaraaUserRows[0].emailID || "support@ithyaraa.com",
        name: ithyaraaUserRows[0].name || "Ithyaraa",
        profilePhoto: ithyaraaUserRows[0].profilePhoto || "/ithyaraa-logo.png",
        verifiedEmail: ithyaraaUserRows[0].verifiedEmail ?? 1
    } : {
        uid: "ithyaraa-inhouse",
        username: "ithyaraa",
        emailID: "support@ithyaraa.com",
        name: "Ithyaraa",
        profilePhoto: "/ithyaraa-logo.png",
        verifiedEmail: 1
    };

    const [rowsExternal] = await db.query(queryExternal);
    const [rowsInHouseCats] = await db.query(queryInHouseCategories);

    // 1. Build temporary brands map
    const brandsMap = {};

    if (Array.isArray(rowsExternal)) {
        for (const row of rowsExternal) {
            const catID = String(row.categoryID);
            if (!brandsMap[catID]) brandsMap[catID] = [];
            
            const exists = brandsMap[catID].some(b => b.uid === row.uid || b.name?.toLowerCase() === row.name?.toLowerCase());
            if (!exists) {
                brandsMap[catID].push({
                    uid: row.uid,
                    username: row.username,
                    emailID: row.emailID,
                    name: row.name,
                    profilePhoto: row.profilePhoto,
                    verifiedEmail: row.verifiedEmail
                });
            }
        }
    }

    if (Array.isArray(rowsInHouseCats)) {
        for (const row of rowsInHouseCats) {
            const catID = String(row.categoryID);
            if (!brandsMap[catID]) brandsMap[catID] = [];

            const exists = brandsMap[catID].some(b => 
                b.uid === ithyaraaBrandObj.uid || 
                b.username?.toLowerCase() === 'ithyaraa' || 
                b.name?.toLowerCase() === 'ithyaraa'
            );

            if (!exists) {
                brandsMap[catID].unshift(ithyaraaBrandObj);
            }
        }
    }

    // 2. Query all categories to build the single JSON containing both brands and carousel products
    const [allCategories] = await db.query(
        `SELECT categoryID, categoryName, megamenuProducts FROM categories ORDER BY \`order\` ASC, categoryID ASC`
    );

    const map = {};

    for (const cat of allCategories) {
        const catID = String(cat.categoryID);
        const categoryBrands = brandsMap[catID] || [];

        let productIDs = [];
        if (cat.megamenuProducts) {
            try {
                productIDs = typeof cat.megamenuProducts === 'string'
                    ? JSON.parse(cat.megamenuProducts)
                    : cat.megamenuProducts;
            } catch (e) {
                productIDs = [];
            }
        }

        let categoryProducts = [];

        // If admin selected specific products for this category
        if (Array.isArray(productIDs) && productIDs.length > 0) {
            const [selectedProdRows] = await db.query(
                `SELECT productID, name, slug, regularPrice, salePrice, featuredImage, brand, brandID, status
                 FROM products
                 WHERE productID IN (?)
                   AND (isDeleted = 0 OR isDeleted IS NULL)
                   AND (status != 'inactive' OR status IS NULL)`,
                [productIDs]
            );
            const prodMap = new Map(selectedProdRows.map(p => [String(p.productID), p]));
            categoryProducts = productIDs.map(id => prodMap.get(String(id))).filter(Boolean);
        }

        // If no products chosen by admin, fallback to top active products for this category
        if (categoryProducts.length === 0) {
            const [fallbackRows] = await db.query(
                `SELECT productID, name, slug, regularPrice, salePrice, featuredImage, brand, brandID, status
                 FROM products p
                 WHERE (p.isDeleted = 0 OR p.isDeleted IS NULL)
                   AND (p.status != 'inactive' OR p.status IS NULL)
                   AND (
                       JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', ?))
                       OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryID', CAST(? AS CHAR)))
                       OR JSON_CONTAINS(p.categories, JSON_QUOTE(CAST(? AS CHAR)))
                       OR JSON_CONTAINS(p.categories, JSON_ARRAY(?))
                       OR JSON_CONTAINS(p.categories, JSON_ARRAY(CAST(? AS CHAR)))
                       OR JSON_CONTAINS(p.categories, JSON_OBJECT('categoryName', ?))
                       OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":', ?, '%'))
                       OR (CAST(p.categories AS CHAR) COLLATE utf8mb4_general_ci LIKE CONCAT('%"categoryid":"', ?, '"%'))
                       OR (LOWER(CAST(p.categories AS CHAR)) COLLATE utf8mb4_general_ci LIKE CONCAT('%"', LOWER(CAST(? AS CHAR)) COLLATE utf8mb4_general_ci, '"%'))
                   )
                 ORDER BY COALESCE(p.displayOrder, 999999) ASC, p.createdAt DESC
                 LIMIT 12`,
                [
                    cat.categoryID, cat.categoryID, cat.categoryID,
                    cat.categoryID, cat.categoryID, cat.categoryName,
                    cat.categoryID, cat.categoryID, cat.categoryName
                ]
            );
            categoryProducts = fallbackRows || [];
        }

        map[catID] = {
            brands: categoryBrands,
            products: await normalizeProductsBrands(categoryProducts)
        };
    }

    return map;
};

module.exports = {
    getCategoryByID,
    insertCategory,
    getFilteredCategories,
    updateCategoryByID,
    deleteCategoryByID,
    removeCategoryFromProducts,
    getFeaturedCategories,
    bulkSetFeatured,
    updateFeaturedOrder,
    updateCategoryOrder,
    getBrandsByCategoryID,
    getAllCategoriesBrandsMap,
    getMegamenuCategoriesBrands,
    updateCategoryMegamenuProducts,
    getCategoryMegamenuProducts
};

// Fetch all categories: categoryID and categoryName only
async function getAllCategoryNamesIDs() {
    const [rows] = await db.query(
        `SELECT categoryID, categoryName FROM categories ORDER BY categoryName ASC`
    );
    return rows || [];
}

module.exports.getAllCategoryNamesIDs = getAllCategoryNamesIDs;

