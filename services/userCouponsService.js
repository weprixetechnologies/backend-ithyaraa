const cartModelMain = require('../model/cartModel');
const couponsModel = require('../model/couponsModel');
const cartService = require('./cartService');
const db = require('../utils/dbconnect');
const {
    fetchProductEligibilityContext,
    checkItemExclusion,
    matchesCouponScope,
    EXCLUSION_ERROR_MESSAGE,
    SCOPE_ERROR_MESSAGE,
} = require('../utils/couponEligibility');

async function applyCouponToCart(couponCode, cartID, uid = null) {
    console.log('=== CART COUPON APPLY START ===');
    console.log('UID:', uid);
    console.log('CartID:', cartID);
    console.log('Coupon code (raw):', couponCode);

    // 1. Get full cart via cartService so pricing (lineTotalBefore) matches checkout
    if (!uid) {
        throw new Error('User ID is required to apply a coupon');
    }

    const cartData = await cartService.getCart(uid);
    const allItems = cartData.items || [];
    console.log('Cart items (all):', allItems.length);

    // 2. Restrict to selected items only (same as checkout)
    const cartItems = allItems.filter(item =>
        item.selected === true || item.selected === 1 || item.selected === null
    );
    console.log('Cart items (selected):', cartItems.length);
    if (!cartItems || cartItems.length === 0) {
        throw new Error('No items selected. Please select the items you want to checkout to apply a coupon.');
    }

    // 3. Get coupon details by code with usage limit check
    await couponsModel.ensureCouponsScopeSchema();
    const [couponRows] = await db.query(
        'SELECT * FROM coupons WHERE couponCode = ? AND (usageLimit IS NULL OR couponUsage < usageLimit)',
        [couponCode]
    );

    if (!couponRows || couponRows.length === 0) {
        console.log('Cart coupon validation failed - no rows found');
        throw new Error('Invalid or expired coupon code');
    }

    const coupon = couponRows[0];

    // 4. Per-user usage limit (skip if no uid)
    if (uid && coupon.maxUsagePerUser != null && Number(coupon.maxUsagePerUser) >= 0) {
        const usedByUser = await couponsModel.getCouponUsageCountByUser(coupon.couponID, uid);
        if (usedByUser >= Number(coupon.maxUsagePerUser)) {
            throw new Error('You have already used this coupon the maximum number of times.');
        }
    }

    // 5. Calculate subtotal for eligible items:
    //    - Exclude combo, make_combo, flash sale, and existing offer products
    //    - Enforce category / product restrictions if configured on the coupon
    const eligibilityContext = await fetchProductEligibilityContext(
        cartItems.map((i) => i.productID),
        db
    );

    let orderSubtotal = 0;
    let subtotal = 0;
    let nonExcludedCount = 0;
    let eligibleItemsCount = 0;

    cartItems.forEach((item) => {
        const lineBefore = item.lineTotalBefore != null
            ? Number(item.lineTotalBefore)
            : (Number(item.salePrice) || Number(item.regularPrice) || 0) * (item.quantity || 1);
        orderSubtotal += lineBefore;

        const { excluded } = checkItemExclusion(item, eligibilityContext);
        if (!excluded) {
            nonExcludedCount++;
            if (matchesCouponScope(item, coupon, eligibilityContext)) {
                subtotal += lineBefore;
                eligibleItemsCount++;
            }
        }
    });

    console.log('Cart orderSubtotal (selected, before coupon):', orderSubtotal);
    console.log('Eligible subtotal (selected, before coupon):', subtotal);

    if (nonExcludedCount === 0) {
        throw new Error(EXCLUSION_ERROR_MESSAGE);
    }

    if (eligibleItemsCount === 0) {
        throw new Error(SCOPE_ERROR_MESSAGE);
    }

    // 6. Minimum order value (backend enforcement) - based on eligible subtotal
    const minOrder = coupon.minOrderValue != null ? Number(coupon.minOrderValue) : null;
    if (minOrder != null && minOrder > 0 && subtotal < minOrder) {
        throw new Error(`Minimum order value of ₹${minOrder} on eligible items is required for this coupon`);
    }

    // 7. Calculate discount
    let discount = 0;
    if (coupon.discountType === 'percentage') {
        discount = subtotal * (Number(coupon.discountValue) / 100);
    } else if (coupon.discountType === 'flat') {
        discount = Number(coupon.discountValue);
    }

    if (Number.isNaN(discount)) discount = 0;
    if (discount > subtotal) discount = subtotal;
    discount = Math.round(discount * 100) / 100;

    const finalTotal = Math.round((subtotal - discount) * 100) / 100;

    console.log('Cart coupon discount computed:', discount, 'finalTotal:', finalTotal);

    return {
        cartID,
        couponCode,
        couponID: coupon.couponID,
        subtotal,
        discount,
        finalTotal,
        eligibleItemsCount,
        totalItemsCount: cartItems.length,
        cartItems
    };
}

async function getOrCreateCart(uid) {
    return await cartModelMain.getOrCreateCart(uid);
}

module.exports = {
    applyCouponToCart,
    getOrCreateCart
};
