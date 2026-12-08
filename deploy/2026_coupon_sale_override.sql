-- ─────────────────────────────────────────────────────────────────────────────
-- PeakForm Bio — coupon override for reduced items
-- Run once in the Supabase SQL editor (or psql). Safe to re-run.
--
-- Background: a product with a `was` price set in Admin → Pricelist is already
-- on sale, so the client portal skips it when a coupon is applied — a GLP cut
-- to $125 doesn't take a further discount on top.
--
-- This column is the deliberate exception. Tick "Override sale-price lock" on
-- a coupon and that one code discounts reduced items too. Everything without
-- it behaves exactly as before.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE coupons
  ADD COLUMN IF NOT EXISTS apply_to_reduced boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN coupons.apply_to_reduced IS
  'When true this coupon also discounts products that carry a was-price (already reduced). Default false.';
