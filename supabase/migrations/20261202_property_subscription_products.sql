-- Reference copy for Neon. The legacy Supabase billing ledger is unchanged.
-- Allow the four new Play products while preserving existing building subscriptions.
BEGIN;
ALTER TABLE private.play_purchases
  DROP CONSTRAINT IF EXISTS play_purchases_product_id_check,
  DROP CONSTRAINT IF EXISTS play_purchases_property_product_check,
  ADD CONSTRAINT play_purchases_property_product_check CHECK (product_id IN (
    'elomara_building_monthly', 'elomara_building_annual',
    'elomara_compound_monthly', 'elomara_compound_annual',
    'elomara_village_monthly', 'elomara_village_annual'
  ));
COMMIT;
