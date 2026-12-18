const model = require('../model/homepageReviewsModel');
const { getCache, setCache, deleteCache } = require('../utils/cacheHelper');
const { SCOPE } = require('../utils/cacheScopes');

const invalidateCache = async () => {
    try {
        await deleteCache(SCOPE.HOMEPAGE_REVIEWS);
    } catch (err) {
        console.error('Failed to invalidate homepage reviews cache:', err.message);
    }
};

/**
 * Public: get active homepage reviews
 */
const getActive = async (req, res) => {
    try {
        try {
            const cached = await getCache(SCOPE.HOMEPAGE_REVIEWS);
            if (cached) {
                return res.status(200).json(cached);
            }
        } catch (cacheErr) {
            console.error('Homepage reviews cache read error:', cacheErr.message);
        }

        const result = await model.getActive();
        if (!result.success) {
            return res.status(500).json(result);
        }

        if (result.tableExists) {
            try {
                await setCache(SCOPE.HOMEPAGE_REVIEWS, result);
            } catch (cacheErr) {
                console.error('Homepage reviews cache write error:', cacheErr.message);
            }
        }

        return res.status(200).json(result);
    } catch (error) {
        console.error('Error in getActive homepage reviews controller:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};

/**
 * Admin: check if homepage_reviews table exists
 */
const getDbStatus = async (req, res) => {
    try {
        const tableExists = await model.checkTableExists();
        return res.status(200).json({
            success: true,
            tableExists,
        });
    } catch (error) {
        console.error('Error checking homepage reviews DB status:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to check database status',
            error: error.message,
        });
    }
};

/**
 * Admin: initialize homepage_reviews table (and optionally seed defaults)
 */
const initDb = async (req, res) => {
    try {
        const seedDefaults = req.body?.seedDefaults !== false;
        const result = await model.initTable({ seedDefaults });
        if (!result.success) {
            return res.status(500).json({
                success: false,
                message: result.error || 'Failed to initialize database table',
            });
        }

        await invalidateCache();
        return res.status(200).json({
            ...result,
            message: result.seeded
                ? `Table created and seeded with ${result.count} reviews.`
                : 'Table initialized successfully.',
        });
    } catch (error) {
        console.error('Error initializing homepage reviews DB:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};

/**
 * Admin: get all homepage reviews + tableExists flag
 */
const getAll = async (req, res) => {
    try {
        const result = await model.getAll();
        if (!result.success) {
            return res.status(500).json(result);
        }
        return res.status(200).json(result);
    } catch (error) {
        console.error('Error in getAll homepage reviews controller:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};

/**
 * Admin: create a homepage review
 */
const create = async (req, res) => {
    try {
        const { name, location, rating, text, product, sortOrder, isActive } = req.body || {};

        if (!name || !String(name).trim()) {
            return res.status(400).json({ success: false, message: 'Customer name is required' });
        }
        if (!text || !String(text).trim()) {
            return res.status(400).json({ success: false, message: 'Review text is required' });
        }

        const parsedRating = rating !== undefined ? Number(rating) : 5;
        if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            return res.status(400).json({ success: false, message: 'Rating must be an integer between 1 and 5' });
        }

        const result = await model.create({
            name,
            location,
            rating: parsedRating,
            text,
            product,
            sortOrder,
            isActive: isActive !== undefined ? isActive : 1,
        });

        if (!result.success) {
            return res.status(result.tableExists === false ? 409 : 400).json({
                success: false,
                tableExists: result.tableExists,
                message: result.error || 'Failed to create homepage review',
            });
        }

        await invalidateCache();
        return res.status(201).json({
            success: true,
            id: result.id,
            message: 'Homepage review added successfully',
        });
    } catch (error) {
        console.error('Error in create homepage review controller:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};

/**
 * Admin: update a homepage review
 */
const update = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, location, rating, text, product, sortOrder, isActive } = req.body || {};

        if (name !== undefined && !String(name).trim()) {
            return res.status(400).json({ success: false, message: 'Customer name cannot be empty' });
        }
        if (text !== undefined && !String(text).trim()) {
            return res.status(400).json({ success: false, message: 'Review text cannot be empty' });
        }
        if (rating !== undefined) {
            const parsedRating = Number(rating);
            if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
                return res.status(400).json({ success: false, message: 'Rating must be an integer between 1 and 5' });
            }
        }

        const result = await model.updateById(id, {
            name,
            location,
            rating: rating !== undefined ? Number(rating) : undefined,
            text,
            product,
            sortOrder,
            isActive,
        });

        if (!result.success) {
            return res.status(result.tableExists === false ? 409 : 400).json({
                success: false,
                tableExists: result.tableExists,
                message: result.error || 'Failed to update homepage review',
            });
        }

        if (!result.updated) {
            return res.status(404).json({ success: false, message: 'Homepage review not found' });
        }

        await invalidateCache();
        return res.status(200).json({
            success: true,
            message: 'Homepage review updated successfully',
        });
    } catch (error) {
        console.error('Error in update homepage review controller:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};

/**
 * Admin: delete a homepage review
 */
const remove = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await model.deleteById(id);

        if (!result.success) {
            return res.status(result.tableExists === false ? 409 : 400).json({
                success: false,
                tableExists: result.tableExists,
                message: result.error || 'Failed to delete homepage review',
            });
        }

        if (!result.deleted) {
            return res.status(404).json({ success: false, message: 'Homepage review not found' });
        }

        await invalidateCache();
        return res.status(200).json({
            success: true,
            message: 'Homepage review deleted successfully',
        });
    } catch (error) {
        console.error('Error in delete homepage review controller:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};

/**
 * Admin: reorder homepage reviews
 */
const reorder = async (req, res) => {
    try {
        const { order } = req.body || {};
        const result = await model.reorder(order);

        if (!result.success) {
            return res.status(result.tableExists === false ? 409 : 400).json({
                success: false,
                tableExists: result.tableExists,
                message: result.error || 'Failed to reorder homepage reviews',
            });
        }

        await invalidateCache();
        return res.status(200).json({
            success: true,
            message: 'Homepage reviews reordered successfully',
        });
    } catch (error) {
        console.error('Error in reorder homepage reviews controller:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
};

module.exports = {
    getActive,
    getDbStatus,
    initDb,
    getAll,
    create,
    update,
    remove,
    reorder,
};
