const db = require('../utils/dbconnect');
const { randomUUID } = require('crypto');
const { normalizeProductBrand, normalizeProductsBrands } = require('../utils/brandHelper');

// Helper: convert various date inputs (including ISO) to MySQL DATETIME
function toMySQLDateTime(value) {
    if (!value) return null;
    try {
        const date = new Date(value);
        if (isNaN(date.getTime())) return null;
        
        const pad = (n) => n.toString().padStart(2, '0');
        // Format to local YYYY-MM-DD HH:MM:SS (respecting TZ=Asia/Kolkata)
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    } catch {
        return null;
    }
}

// Helper: convert to MySQL DATE (YYYY-MM-DD)
function toMySQLDate(value) {
    if (!value) return null;
    try {
        const date = new Date(value);
        if (isNaN(date.getTime())) return null;
        const pad = (n) => n.toString().padStart(2, '0');
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    } catch {
        return null;
    }
}

// Helper function to safely parse JSON fields
function safeParseJSON(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            return value;
        }
    }
    return value;
}

// Create presale product
const createPresaleProduct = async (productData) => {
    try {
        const {
            presaleProductID,
            name,
            description,
            regularPrice,
            salePrice,
            discountType,
            discountValue,
            type = 'variable',
            status = 'active',
            offerID,
            overridePrice,
            tab1,
            tab2,
            tab3,
            featuredImage,
            productAttributes,
            categories,
            brand,
            galleryImage,
            brandID,
            custom_inputs,
            allowCustomerImageUpload = 0,
            sizeChartUrl,
            expectedDeliveryDate,
            minOrderQuantity = 1,
            maxOrderQuantity,
            totalAvailableQuantity,
            reservedQuantity = 0,
            preSaleStartDate,
            preSaleEndDate,
            earlyBirdDiscount,
            earlyBirdEndDate
        } = productData;

        const query = `
            INSERT INTO presale_products (
                presaleProductID, name, description, regularPrice, salePrice,
                discountType, discountValue, type, status, offerID, overridePrice,
                tab1, tab2, tab3, featuredImage, productAttributes, categories,
                brand, galleryImage, brandID, custom_inputs, allowCustomerImageUpload, sizeChartUrl,
                expectedDeliveryDate, minOrderQuantity, maxOrderQuantity,
                totalAvailableQuantity, reservedQuantity, preSaleStartDate,
                preSaleEndDate, earlyBirdDiscount, earlyBirdEndDate
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const values = [
            presaleProductID,
            name,
            description || null,
            regularPrice,
            salePrice || null,
            discountType || null,
            discountValue || null,
            type,
            status,
            offerID || null,
            overridePrice || null,
            tab1 || null,
            tab2 || null,
            tab3 || null,
            featuredImage ? JSON.stringify(featuredImage) : null,
            productAttributes ? JSON.stringify(productAttributes) : null,
            categories ? JSON.stringify(categories) : null,
            brand || null,
            galleryImage ? JSON.stringify(galleryImage) : null,
            brandID || null,
            custom_inputs ? JSON.stringify(custom_inputs) : null,
            allowCustomerImageUpload ? 1 : 0,
            sizeChartUrl || null,
            toMySQLDate(expectedDeliveryDate),
            minOrderQuantity,
            maxOrderQuantity || null,
            totalAvailableQuantity || null,
            reservedQuantity,
            toMySQLDateTime(preSaleStartDate),
            toMySQLDateTime(preSaleEndDate),
            earlyBirdDiscount || null,
            toMySQLDateTime(earlyBirdEndDate)
        ];

        const [result] = await db.query(query, values);
        return {
            success: true,
            message: 'Presale product created successfully',
            id: result.insertId
        };
    } catch (error) {
        console.error('Error creating presale product:', error);
        throw error;
    }
};

// Get all presale products
const getAllPresaleProducts = async (filters = {}) => {
    try {
        let whereConditions = [];
        let queryParams = [];

        if (filters.status) {
            whereConditions.push('status = ?');
            queryParams.push(filters.status);
        }

        if (filters.brandID) {
            whereConditions.push('brandID = ?');
            queryParams.push(filters.brandID);
        }

        const whereClause = whereConditions.length > 0
            ? `WHERE ${whereConditions.join(' AND ')}`
            : '';

        const query = `
            SELECT * FROM presale_products 
            ${whereClause}
            ORDER BY createdAt DESC
        `;

        const [rows] = await db.query(query, queryParams);
        
        // Parse JSON fields for all products
        const jsonFields = ['featuredImage', 'productAttributes', 'categories', 'galleryImage', 'custom_inputs'];
        const parsedRows = rows.map(product => {
            const parsed = { ...product };
            jsonFields.forEach(field => {
                if (parsed[field]) {
                    parsed[field] = safeParseJSON(parsed[field]);
                }
            });
            return parsed;
        });
        return await normalizeProductsBrands(parsedRows);
    } catch (error) {
        console.error('Error fetching presale products:', error);
        throw error;
    }
};

// Search presale products (returns only name and ID)
const searchPresaleProducts = async (searchTerm = '') => {
    try {
        let query = `
            SELECT presaleProductID, name 
            FROM presale_products 
            WHERE status = 'active'
        `;
        const queryParams = [];

        if (searchTerm && searchTerm.trim() !== '') {
            query += ` AND (name LIKE ? OR presaleProductID LIKE ?)`;
            const searchPattern = `%${searchTerm.trim()}%`;
            queryParams.push(searchPattern, searchPattern);
        }

        query += ` ORDER BY name ASC LIMIT 50`;

        const [rows] = await db.query(query, queryParams);
        return rows;
    } catch (error) {
        console.error('Error searching presale products:', error);
        throw error;
    }
};

// Get total count of presale products
const getPresaleProductsCount = async () => {
    try {
        const [countResult] = await db.query(
            'SELECT COUNT(*) as total FROM presale_products'
        );
        return countResult[0].total;
    } catch (error) {
        console.error('Error fetching presale products count:', error);
        throw error;
    }
};

// Get presale products with limit and offset (only specific fields)
const getPresaleProductsPaginated = async (limit, offset) => {
    try {
        const query = `
            SELECT 
                presaleProductID,
                name,
                regularPrice,
                salePrice,
                discountType,
                discountValue,
                status,
                featuredImage,
                categories,
                brand,
                brandID,
                preSaleStartDate,
                preSaleEndDate
            FROM presale_products 
            ORDER BY createdAt DESC
            LIMIT ? OFFSET ?
        `;
        const [rows] = await db.query(query, [limit, offset]);
        
        // Parse JSON fields for all products
        const jsonFields = ['featuredImage', 'categories'];
        const parsedRows = rows.map(product => {
            const parsed = { ...product };
            jsonFields.forEach(field => {
                if (parsed[field]) {
                    parsed[field] = safeParseJSON(parsed[field]);
                }
            });
            return parsed;
        });
        return await normalizeProductsBrands(parsedRows);
    } catch (error) {
        console.error('Error fetching paginated presale products:', error);
        throw error;
    }
};

// Get presale product by ID
const getPresaleProductByID = async (presaleProductID) => {
    try {
        const [rows] = await db.query(
            'SELECT * FROM presale_products WHERE presaleProductID = ?',
            [presaleProductID]
        );
        
        if (rows.length === 0) {
            return null;
        }

        const product = rows[0];

        // Parse JSON fields
        const jsonFields = ['featuredImage', 'productAttributes', 'categories', 'galleryImage', 'custom_inputs'];
        jsonFields.forEach(field => {
            if (product[field]) {
                product[field] = safeParseJSON(product[field]);
            }
        });

        // Fetch variations for this product (presaleProductID is used as productID in variations table)
        const [variationRows] = await db.query(
            'SELECT * FROM variations WHERE productID = ?',
            [presaleProductID]
        );

        // Parse variationValues JSON for each variation
        const variations = (variationRows || []).map(v => {
            try {
                return {
                    ...v,
                    variationValues: typeof v.variationValues === 'string' 
                        ? JSON.parse(v.variationValues) 
                        : v.variationValues
                };
            } catch {
                return {
                    ...v,
                    variationValues: v.variationValues
                };
            }
        });

        product.variations = variations;

        return await normalizeProductBrand(product);
    } catch (error) {
        console.error('Error fetching presale product:', error);
        throw error;
    }
};

// Update presale product
const updatePresaleProduct = async (presaleProductID, productData) => {
    try {
        const updateFields = [];
        const values = [];

        // Fields that should NOT be updated
        const excludedFields = [
            'presaleProductID',
            'id',
            'createdAt',
            'updatedAt',
            'attributes',  // This column doesn't exist in the table
            'productVariations',  // Variations are stored in a separate table
            'variations'  // Variations are stored in a separate table
        ];

        Object.keys(productData).forEach(key => {
            // Skip excluded fields
            if (!excludedFields.includes(key) && productData[key] !== undefined) {
                if (['featuredImage', 'productAttributes', 'categories', 'galleryImage', 'custom_inputs'].includes(key)) {
                    updateFields.push(`${key} = ?`);
                    // Handle null or empty values for JSON fields
                    if (productData[key] === null || productData[key] === '') {
                        values.push(null);
                    } else {
                        values.push(JSON.stringify(productData[key]));
                    }
                } else if (key === 'allowCustomerImageUpload') {
                    updateFields.push(`${key} = ?`);
                    values.push(productData[key] ? 1 : 0);
                } else if (['preSaleStartDate', 'preSaleEndDate', 'earlyBirdEndDate'].includes(key)) {
                    // Convert DATETIME fields
                    updateFields.push(`${key} = ?`);
                    values.push(toMySQLDateTime(productData[key]));
                } else if (key === 'expectedDeliveryDate') {
                    // Convert DATE field
                    updateFields.push(`${key} = ?`);
                    values.push(toMySQLDate(productData[key]));
                } else {
                    updateFields.push(`${key} = ?`);
                    // Handle null values properly
                    values.push(productData[key] === '' ? null : productData[key]);
                }
            }
        });

        if (updateFields.length === 0) {
            return { success: false, message: 'No fields to update' };
        }

        values.push(presaleProductID);

        const query = `
            UPDATE presale_products 
            SET ${updateFields.join(', ')}, updatedAt = NOW()
            WHERE presaleProductID = ?
        `;

        const [result] = await db.query(query, values);
        return {
            success: result.affectedRows > 0,
            message: result.affectedRows > 0 ? 'Presale product updated successfully' : 'No changes made'
        };
    } catch (error) {
        console.error('Error updating presale product:', error);
        throw error;
    }
};

// Delete presale product
const deletePresaleProduct = async (presaleProductID) => {
    try {
        // First, delete all variations associated with this presale product
        // Note: presaleProductID is used as productID in the variations table
        await db.query(
            'DELETE FROM variations WHERE productID = ?',
            [presaleProductID]
        );

        // Then delete the presale product
        const [result] = await db.query(
            'DELETE FROM presale_products WHERE presaleProductID = ?',
            [presaleProductID]
        );
        return {
            success: result.affectedRows > 0,
            message: result.affectedRows > 0 ? 'Presale product deleted successfully' : 'Product not found'
        };
    } catch (error) {
        console.error('Error deleting presale product:', error);
        throw error;
    }
};

// Bulk delete presale products
const bulkDeletePresaleProducts = async (presaleProductIDs) => {
    try {
        if (!Array.isArray(presaleProductIDs) || presaleProductIDs.length === 0) {
            return {
                success: false,
                message: 'presaleProductIDs must be a non-empty array'
            };
        }

        // Delete all variations associated with these presale products
        const placeholders = presaleProductIDs.map(() => '?').join(',');
        await db.query(
            `DELETE FROM variations WHERE productID IN (${placeholders})`,
            presaleProductIDs
        );

        // Delete the presale products
        const [result] = await db.query(
            `DELETE FROM presale_products WHERE presaleProductID IN (${placeholders})`,
            presaleProductIDs
        );

        return {
            success: true,
            message: `${result.affectedRows} presale product(s) deleted successfully`,
            deletedCount: result.affectedRows
        };
    } catch (error) {
        console.error('Error bulk deleting presale products:', error);
        throw error;
    }
};

module.exports = {
    createPresaleProduct,
    getAllPresaleProducts,
    getPresaleProductsCount,
    getPresaleProductsPaginated,
    getPresaleProductByID,
    updatePresaleProduct,
    deletePresaleProduct,
    bulkDeletePresaleProducts,
    searchPresaleProducts
};
