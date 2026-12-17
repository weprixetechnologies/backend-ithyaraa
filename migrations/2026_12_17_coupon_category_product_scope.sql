-- ============================================================================
-- Coupon: category and product access restrictions
-- Backward compatible: NULL / empty array means coupon applies to all eligible items
-- (combo, make_combo, flash sale, and existing offer products are always excluded).
-- ============================================================================

ALTER TABLE coupons
ADD COLUMN IF NOT EXISTS applicableCategories LONGTEXT NULL DEFAULT NULL
COMMENT 'JSON array of allowed category IDs; NULL/[] = all categories'
AFTER minOrderValue;

ALTER TABLE coupons
ADD COLUMN IF NOT EXISTS applicableProducts LONGTEXT NULL DEFAULT NULL
COMMENT 'JSON array of allowed productIDs; NULL/[] = all products'
AFTER applicableCategories;
