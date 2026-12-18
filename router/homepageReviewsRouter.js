const express = require('express');
const router = express.Router();
const homepageReviewsController = require('../controllers/homepageReviewsController');
const authAdminMiddleware = require('../middleware/authAdminMiddleware');

// Public route – for storefront homepage
router.get('/active', homepageReviewsController.getActive);

// Admin routes
router.get('/admin/db-status', authAdminMiddleware.verifyAccessToken, homepageReviewsController.getDbStatus);
router.post('/admin/initdb', authAdminMiddleware.verifyAccessToken, homepageReviewsController.initDb);
router.get('/admin', authAdminMiddleware.verifyAccessToken, homepageReviewsController.getAll);
router.post('/admin', authAdminMiddleware.verifyAccessToken, homepageReviewsController.create);
router.post('/admin/reorder', authAdminMiddleware.verifyAccessToken, homepageReviewsController.reorder);
router.put('/admin/:id', authAdminMiddleware.verifyAccessToken, homepageReviewsController.update);
router.delete('/admin/:id', authAdminMiddleware.verifyAccessToken, homepageReviewsController.remove);

module.exports = router;
