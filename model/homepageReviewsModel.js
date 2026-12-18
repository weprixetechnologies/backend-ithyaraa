const db = require('../utils/dbconnect');

const TABLE_NAME = 'homepage_reviews';

const DEFAULT_TESTIMONIALS = [
    {
        name: 'Priya Sharma',
        location: 'Mumbai',
        rating: 5,
        text: 'Absolutely love the quality of fabrics! The ethnic wear collection is stunning and I always get compliments.',
        product: 'Silk Saree Collection',
        sortOrder: 1,
        isActive: 1,
    },
    {
        name: 'Ananya Reddy',
        location: 'Hyderabad',
        rating: 5,
        text: 'Ithyaraa has the most beautiful designs. The packaging was premium and delivery was super fast!',
        product: 'Designer Kurti Set',
        sortOrder: 2,
        isActive: 1,
    },
    {
        name: 'Meera Krishnan',
        location: 'Chennai',
        rating: 5,
        text: "I've been shopping here for months now. The pre-booking feature is amazing — I always get exclusive pieces!",
        product: 'Bridal Lehenga',
        sortOrder: 3,
        isActive: 1,
    },
    {
        name: 'Sneha Patel',
        location: 'Ahmedabad',
        rating: 4,
        text: 'Great variety and affordable prices. The customer service team was really helpful with my order.',
        product: 'Cotton Dress',
        sortOrder: 4,
        isActive: 1,
    },
    {
        name: 'Kavya Nair',
        location: 'Kochi',
        rating: 5,
        text: "The best online fashion store I've ever shopped at. Every piece feels like it was curated just for me!",
        product: 'Anarkali Suit',
        sortOrder: 5,
        isActive: 1,
    },
];

/**
 * Check if homepage_reviews table exists in the active database
 */
const checkTableExists = async () => {
    const [rows] = await db.query(
        `SELECT COUNT(*) AS cnt
         FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?`,
        [TABLE_NAME]
    );
    return Number(rows[0]?.cnt || 0) > 0;
};

/**
 * Create homepage_reviews table if missing and optionally seed defaults when empty
 */
const initTable = async ({ seedDefaults = true } = {}) => {
    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS homepage_reviews (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(150) NOT NULL,
                location VARCHAR(150) DEFAULT NULL,
                rating TINYINT NOT NULL DEFAULT 5,
                text TEXT NOT NULL,
                product VARCHAR(200) DEFAULT NULL,
                sortOrder INT NOT NULL DEFAULT 0,
                isActive TINYINT(1) NOT NULL DEFAULT 1,
                createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
                updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
        `);

        let seeded = false;
        const [countRows] = await db.query(`SELECT COUNT(*) AS cnt FROM homepage_reviews`);
        let count = Number(countRows[0]?.cnt || 0);

        if (seedDefaults && count === 0) {
            for (const item of DEFAULT_TESTIMONIALS) {
                await db.query(
                    `INSERT INTO homepage_reviews (name, location, rating, text, product, sortOrder, isActive)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        item.name,
                        item.location,
                        item.rating,
                        item.text,
                        item.product,
                        item.sortOrder,
                        item.isActive,
                    ]
                );
            }
            seeded = true;
            count = DEFAULT_TESTIMONIALS.length;
        }

        return {
            success: true,
            tableExists: true,
            seeded,
            count,
        };
    } catch (error) {
        console.error('Error initializing homepage_reviews table:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Get active homepage reviews for public storefront
 */
const getActive = async () => {
    try {
        const exists = await checkTableExists();
        if (!exists) {
            return { success: true, tableExists: false, data: [] };
        }

        const [rows] = await db.query(
            `SELECT id, name, location, rating, text, product, sortOrder, isActive, createdAt, updatedAt
             FROM homepage_reviews
             WHERE isActive = 1
             ORDER BY sortOrder ASC, id ASC`
        );

        return {
            success: true,
            tableExists: true,
            data: rows.map((row) => ({
                ...row,
                rating: Number(row.rating || 5),
                isActive: Boolean(row.isActive),
            })),
        };
    } catch (error) {
        console.error('Error fetching active homepage reviews:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Get all homepage reviews for admin management
 */
const getAll = async () => {
    try {
        const exists = await checkTableExists();
        if (!exists) {
            return { success: true, tableExists: false, data: [] };
        }

        const [rows] = await db.query(
            `SELECT id, name, location, rating, text, product, sortOrder, isActive, createdAt, updatedAt
             FROM homepage_reviews
             ORDER BY sortOrder ASC, id ASC`
        );

        return {
            success: true,
            tableExists: true,
            data: rows.map((row) => ({
                ...row,
                rating: Number(row.rating || 5),
                isActive: Boolean(row.isActive),
            })),
        };
    } catch (error) {
        console.error('Error fetching all homepage reviews:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Create a new homepage review
 */
const create = async ({ name, location = null, rating = 5, text, product = null, sortOrder = 0, isActive = 1 }) => {
    try {
        const exists = await checkTableExists();
        if (!exists) {
            return {
                success: false,
                tableExists: false,
                error: 'Database table homepage_reviews does not exist. Please initialize the database first.',
            };
        }

        const [result] = await db.query(
            `INSERT INTO homepage_reviews (name, location, rating, text, product, sortOrder, isActive)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                String(name).trim(),
                location ? String(location).trim() : null,
                Number(rating),
                String(text).trim(),
                product ? String(product).trim() : null,
                Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0,
                isActive ? 1 : 0,
            ]
        );

        return { success: true, id: result.insertId };
    } catch (error) {
        console.error('Error creating homepage review:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Update an existing homepage review
 */
const updateById = async (id, { name, location, rating, text, product, sortOrder, isActive }) => {
    try {
        const exists = await checkTableExists();
        if (!exists) {
            return {
                success: false,
                tableExists: false,
                error: 'Database table homepage_reviews does not exist. Please initialize the database first.',
            };
        }

        const updates = [];
        const params = [];

        if (name !== undefined) {
            updates.push('name = ?');
            params.push(String(name).trim());
        }
        if (location !== undefined) {
            updates.push('location = ?');
            params.push(location ? String(location).trim() : null);
        }
        if (rating !== undefined) {
            updates.push('rating = ?');
            params.push(Number(rating));
        }
        if (text !== undefined) {
            updates.push('text = ?');
            params.push(String(text).trim());
        }
        if (product !== undefined) {
            updates.push('product = ?');
            params.push(product ? String(product).trim() : null);
        }
        if (sortOrder !== undefined) {
            updates.push('sortOrder = ?');
            params.push(Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0);
        }
        if (isActive !== undefined) {
            updates.push('isActive = ?');
            params.push(isActive ? 1 : 0);
        }

        if (updates.length === 0) {
            return { success: false, error: 'No fields provided to update.' };
        }

        params.push(id);
        const [result] = await db.query(
            `UPDATE homepage_reviews SET ${updates.join(', ')} WHERE id = ?`,
            params
        );

        return { success: true, updated: result.affectedRows > 0 };
    } catch (error) {
        console.error('Error updating homepage review:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Delete a homepage review
 */
const deleteById = async (id) => {
    try {
        const exists = await checkTableExists();
        if (!exists) {
            return {
                success: false,
                tableExists: false,
                error: 'Database table homepage_reviews does not exist. Please initialize the database first.',
            };
        }

        const [result] = await db.query('DELETE FROM homepage_reviews WHERE id = ?', [id]);
        return { success: true, deleted: result.affectedRows > 0 };
    } catch (error) {
        console.error('Error deleting homepage review:', error);
        return { success: false, error: error.message };
    }
};

/**
 * Reorder homepage reviews
 */
const reorder = async (order) => {
    if (!Array.isArray(order) || order.length === 0) {
        return { success: false, error: 'Invalid order array.' };
    }
    try {
        const exists = await checkTableExists();
        if (!exists) {
            return {
                success: false,
                tableExists: false,
                error: 'Database table homepage_reviews does not exist. Please initialize the database first.',
            };
        }

        for (let i = 0; i < order.length; i++) {
            await db.query('UPDATE homepage_reviews SET sortOrder = ? WHERE id = ?', [i + 1, order[i]]);
        }
        return { success: true };
    } catch (error) {
        console.error('Error reordering homepage reviews:', error);
        return { success: false, error: error.message };
    }
};

module.exports = {
    checkTableExists,
    initTable,
    getActive,
    getAll,
    create,
    updateById,
    deleteById,
    reorder,
};
