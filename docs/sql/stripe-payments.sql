-- PostgreSQL migration for an existing Sedar Soaps database.
-- Run once before using Stripe if the database was created by an older version.
BEGIN;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS stripe_session_id varchar(255);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS stripe_amount_minor bigint;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS stripe_currency varchar(3);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS stripe_attempt integer;
CREATE UNIQUE INDEX IF NOT EXISTS payments_stripe_session_id_unique ON payments (stripe_session_id);

-- Hibernate can generate an enum CHECK constraint without updating it later.
-- Replace only the old payment-method check, preserving all other constraints.
DO $$
DECLARE old_check record;
BEGIN
  FOR old_check IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'payments'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%payment_method%'
      AND pg_get_constraintdef(oid) NOT LIKE '%STRIPE%'
  LOOP
    EXECUTE format('ALTER TABLE payments DROP CONSTRAINT %I', old_check.conname);
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'payments'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%payment_method%'
      AND pg_get_constraintdef(oid) LIKE '%STRIPE%'
  ) THEN
    ALTER TABLE payments ADD CONSTRAINT payments_payment_method_check
      CHECK (payment_method IN ('CASH_ON_DELIVERY', 'STRIPE'));
  END IF;
END $$;
COMMIT;
