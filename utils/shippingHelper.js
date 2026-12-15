const settingsModel = require('../model/settingsModel');
const cartModel = require('../model/cartModel');
const { isInhouseIdentifier } = require('./brandHelper');

const parseNumberSafe = (val, fallback) => {
    if (val === null || val === undefined || val === '') return fallback;
    const num = Number(val);
    return Number.isNaN(num) ? fallback : Math.max(0, num);
};

const parseBoolSafe = (val, fallback) => {
    if (val === null || val === undefined || val === '') return fallback;
    const s = String(val).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'no') return false;
    return fallback;
};

/**
 * Fetch normalized delivery & shipping settings from the `settings` table.
 */
async function getDeliverySettings(connection = null) {
    let settingsMap = {};
    if (connection) {
        const [rows] = await connection.query(
            `SELECT setting_key, setting_value FROM settings
             WHERE setting_key IN (
                'shipping_fee',
                'free_shipping_enabled',
                'free_shipping_threshold',
                'cod_handling_fee',
                'custom_delivery_enabled',
                'custom_delivery_rules'
             )`
        );
        for (const r of rows || []) {
            settingsMap[r.setting_key] = r.setting_value;
        }
    } else {
        settingsMap = await settingsModel.getAllSettings();
    }

    const standardShippingFee = parseNumberSafe(settingsMap.shipping_fee, 50);
    const freeShippingEnabled = parseBoolSafe(settingsMap.free_shipping_enabled, true);
    const freeShippingThreshold = parseNumberSafe(settingsMap.free_shipping_threshold, 999);
    const codHandlingFee = parseNumberSafe(settingsMap.cod_handling_fee, 8);
    const customDeliveryEnabled = parseBoolSafe(settingsMap.custom_delivery_enabled, false);

    let customDeliveryRules = [];
    if (settingsMap.custom_delivery_rules) {
        try {
            const parsed = typeof settingsMap.custom_delivery_rules === 'string'
                ? JSON.parse(settingsMap.custom_delivery_rules)
                : settingsMap.custom_delivery_rules;
            if (Array.isArray(parsed)) {
                customDeliveryRules = parsed
                    .map((r) => ({
                        minOrder: parseNumberSafe(r.minOrder, 0),
                        maxOrder: (r.maxOrder === null || r.maxOrder === undefined || r.maxOrder === '')
                            ? null
                            : parseNumberSafe(r.maxOrder, null),
                        charge: parseNumberSafe(r.charge, 0),
                    }))
                    .sort((a, b) => a.minOrder - b.minOrder);
            }
        } catch (err) {
            console.error('[shippingHelper] Failed to parse custom_delivery_rules:', err.message);
        }
    }

    return {
        standardShippingFee,
        freeShippingEnabled,
        freeShippingThreshold,
        codHandlingFee,
        customDeliveryEnabled,
        customDeliveryRules,
    };
}

/**
 * Determine in-house shipping fee for a given subtotal after discounts.
 */
function resolveInhouseCharge(subtotalAfterDiscount, deliverySettings) {
    const amount = Math.max(0, Number(subtotalAfterDiscount) || 0);

    if (deliverySettings.freeShippingEnabled && amount >= deliverySettings.freeShippingThreshold) {
        return 0;
    }

    if (deliverySettings.customDeliveryEnabled && deliverySettings.customDeliveryRules.length > 0) {
        for (const rule of deliverySettings.customDeliveryRules) {
            const aboveMin = amount >= rule.minOrder;
            const belowMax = rule.maxOrder === null || amount <= rule.maxOrder;
            if (aboveMin && belowMax) {
                return rule.charge;
            }
        }
    }

    return deliverySettings.standardShippingFee;
}

/**
 * Calculate cart / order shipping across selected items.
 * Also mutates `item.brandShippingFee` when `assignPerItem` is true (used in order placement).
 */
async function calculateCartShipping(selectedItems, subtotalAfterDiscount, { assignPerItem = false } = {}) {
    const deliverySettings = await getDeliverySettings();
    const amount = Math.max(0, Number(subtotalAfterDiscount) || 0);

    if (deliverySettings.freeShippingEnabled && amount >= deliverySettings.freeShippingThreshold) {
        if (assignPerItem) {
            selectedItems.forEach((item) => { item.brandShippingFee = 0; });
        }
        return 0;
    }

    const isItemInhouse = (item) =>
        isInhouseIdentifier(item.brandID) ||
        item.productType === 'combo' ||
        item.productType === 'make_combo' ||
        item.productType === 'customproduct';

    const uniqueBrandIDs = [
        ...new Set(
            selectedItems
                .filter((i) => !isItemInhouse(i) && i.brandID)
                .map((i) => i.brandID)
        ),
    ];
    const hasInhouse = selectedItems.some((i) => isItemInhouse(i));

    const brandShippingMap = uniqueBrandIDs.length > 0
        ? await cartModel.getBrandShippingCharges(uniqueBrandIDs)
        : new Map();
    const inhouseFee = hasInhouse ? resolveInhouseCharge(amount, deliverySettings) : 0;

    let totalShippingFee = 0;

    if (assignPerItem) {
        const processedBrands = new Set();
        let inhouseAssigned = false;

        selectedItems.forEach((item) => {
            item.brandShippingFee = 0;
            if (!isItemInhouse(item) && item.brandID) {
                if (!processedBrands.has(item.brandID)) {
                    const fee = Number(brandShippingMap.get(item.brandID) || 0);
                    item.brandShippingFee = fee;
                    totalShippingFee += fee;
                    processedBrands.add(item.brandID);
                }
            } else if (!inhouseAssigned && isItemInhouse(item)) {
                item.brandShippingFee = inhouseFee;
                totalShippingFee += inhouseFee;
                inhouseAssigned = true;
            }
        });
    } else {
        uniqueBrandIDs.forEach((bid) => {
            totalShippingFee += Number(brandShippingMap.get(bid) || 0);
        });
        totalShippingFee += inhouseFee;
    }

    return Number(totalShippingFee.toFixed(2));
}

/**
 * Calculate single-product shipping fee for Buy Now (supports productID or brandID).
 */
async function calculateSingleProductShipping(subtotalAfterDiscount, { productID = null, brandID = null } = {}, connection = null) {
    const db = require('./dbconnect');
    const runner = connection || db;
    const deliverySettings = await getDeliverySettings(connection);
    const amount = Math.max(0, Number(subtotalAfterDiscount) || 0);

    if (deliverySettings.freeShippingEnabled && amount >= deliverySettings.freeShippingThreshold) {
        return 0;
    }

    if (productID) {
        const [prodRows] = await runner.query(
            `SELECT p.brandID, u.shippingCharge AS brandShippingCharge
             FROM products p
             LEFT JOIN users u ON p.brandID = u.uid
             WHERE p.productID = ? LIMIT 1`,
            [productID]
        );
        if (prodRows && prodRows.length > 0) {
            const pBrandID = prodRows[0].brandID;
            if (pBrandID && !isInhouseIdentifier(pBrandID)) {
                return Number(prodRows[0].brandShippingCharge || 0);
            }
        }
    } else if (brandID && !isInhouseIdentifier(brandID)) {
        const [rows] = await runner.query(
            'SELECT shippingCharge FROM users WHERE uid = ? LIMIT 1',
            [brandID]
        );
        if (rows && rows.length > 0) {
            return Number(rows[0].shippingCharge || 0);
        }
    }

    return resolveInhouseCharge(amount, deliverySettings);
}

module.exports = {
    getDeliverySettings,
    resolveInhouseCharge,
    calculateCartShipping,
    calculateSingleProductShipping,
};
