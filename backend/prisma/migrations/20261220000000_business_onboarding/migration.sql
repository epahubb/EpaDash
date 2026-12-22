BEGIN;

ALTER TABLE "business_client"
  ADD COLUMN "registration_jurisdiction" TEXT,
  ADD COLUMN "registration_number" TEXT,
  ADD COLUMN "contact_person" TEXT,
  ADD COLUMN "contact_phone" TEXT,
  ADD COLUMN "business_address" TEXT,
  ADD CONSTRAINT "business_client_registration_pair_check" CHECK (
    ("registration_jurisdiction" IS NULL AND "registration_number" IS NULL) OR
    ("registration_jurisdiction" IS NOT NULL AND "registration_number" IS NOT NULL
      AND "registration_jurisdiction" ~ '^[A-Z]{2}$' AND "registration_number" ~ '^[A-Z0-9][A-Z0-9./-]{0,63}$')
  );
CREATE UNIQUE INDEX "business_client_registration_key"
  ON "business_client"("registration_jurisdiction", "registration_number");

CREATE TABLE "business_application" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "account_id" UUID NOT NULL REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "company_name" TEXT NOT NULL,
  "registration_jurisdiction" TEXT NOT NULL,
  "registration_number" TEXT NOT NULL,
  "contact_person" TEXT NOT NULL,
  "contact_email" TEXT NOT NULL,
  "contact_phone" TEXT NOT NULL,
  "business_address" TEXT NOT NULL,
  "certificate_sha256" TEXT NOT NULL,
  "certificate" BYTEA NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "request_fingerprint" TEXT NOT NULL,
  "status_code" TEXT NOT NULL DEFAULT 'pending',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewer_id" UUID REFERENCES "administrator"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "business_id" UUID UNIQUE REFERENCES "business_client"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "decided_at" TIMESTAMPTZ(6),
  "decision_reason" TEXT,
  CONSTRAINT "business_application_registration_check" CHECK (
    "registration_jurisdiction" ~ '^[A-Z]{2}$' AND "registration_number" ~ '^[A-Z0-9][A-Z0-9./-]{0,63}$'
  ),
  CONSTRAINT "business_application_certificate_check" CHECK (
    octet_length("certificate") BETWEEN 10 AND 1048576 AND "certificate_sha256" ~ '^[a-f0-9]{64}$'
  ),
  CONSTRAINT "business_application_decision_check" CHECK (
    ("status_code" = 'pending' AND "reviewer_id" IS NULL AND "business_id" IS NULL
      AND "decided_at" IS NULL AND "decision_reason" IS NULL)
    OR ("status_code" IN ('approved', 'rejected') AND "reviewer_id" IS NOT NULL
      AND "decided_at" IS NOT NULL AND "decision_reason" IS NOT NULL
      AND (("status_code" = 'approved' AND "business_id" IS NOT NULL)
        OR ("status_code" = 'rejected' AND "business_id" IS NULL)))
  )
);
CREATE UNIQUE INDEX "business_application_account_id_idempotency_key_key" ON "business_application"("account_id", "idempotency_key");
CREATE INDEX "business_application_account_id_id_idx" ON "business_application"("account_id", "id");
CREATE INDEX "business_application_reviewer_id_idx" ON "business_application"("reviewer_id");
CREATE UNIQUE INDEX "business_application_pending_company_key"
  ON "business_application" ("registration_jurisdiction", "registration_number") WHERE "status_code" = 'pending';

CREATE FUNCTION protect_business_application() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Business application history cannot be deleted' USING ERRCODE = '23514';
  END IF;
  IF OLD.status_code <> 'pending' OR NEW.status_code NOT IN ('approved', 'rejected')
    OR (to_jsonb(OLD) - ARRAY['status_code','reviewer_id','business_id','decided_at','decision_reason'])
       IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['status_code','reviewer_id','business_id','decided_at','decision_reason']) THEN
    RAISE EXCEPTION 'Business application evidence and decisions are immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER business_application_immutable BEFORE UPDATE OR DELETE ON "business_application"
  FOR EACH ROW EXECUTE FUNCTION protect_business_application();

INSERT INTO "role" ("code") VALUES ('business_status_manager') ON CONFLICT ("code") DO NOTHING;
INSERT INTO "permission" ("code") VALUES ('businesses:status') ON CONFLICT ("code") DO NOTHING;
INSERT INTO "role_permission" ("role_id", "permission_code")
SELECT "id", 'businesses:status' FROM "role" WHERE "code" = 'business_status_manager'
ON CONFLICT ("role_id", "permission_code") DO NOTHING;
COMMIT;
