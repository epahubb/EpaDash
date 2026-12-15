BEGIN;

CREATE TABLE "business_verification" (
  "account_id" UUID PRIMARY KEY REFERENCES "auth_business_invitation"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewer_id" UUID NOT NULL REFERENCES "administrator"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "business_id" UUID UNIQUE REFERENCES "business_client"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "decision_code" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "business_verification_decision_check" CHECK (
    ("decision_code" = 'approved' AND "business_id" IS NOT NULL)
    OR ("decision_code" = 'rejected' AND "business_id" IS NULL)
  )
);
CREATE INDEX "business_verification_reviewer_id_idx" ON "business_verification"("reviewer_id");

CREATE TABLE "account_audit_event" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "actor_id" UUID NOT NULL REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "target_type" TEXT NOT NULL,
  "target_id" UUID NOT NULL,
  "action" TEXT NOT NULL,
  "decision" TEXT,
  "reason" TEXT,
  "request_id" UUID NOT NULL,
  "database_operator" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "account_audit_event_target_type_target_id_created_at_idx" ON "account_audit_event"("target_type", "target_id", "created_at");
CREATE INDEX "account_audit_event_actor_id_created_at_idx" ON "account_audit_event"("actor_id", "created_at");

CREATE FUNCTION reject_account_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Account history rows are append-only' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER account_audit_event_append_only BEFORE UPDATE OR DELETE ON "account_audit_event"
  FOR EACH ROW EXECUTE FUNCTION reject_account_history_mutation();
CREATE TRIGGER business_verification_append_only BEFORE UPDATE OR DELETE ON "business_verification"
  FOR EACH ROW EXECUTE FUNCTION reject_account_history_mutation();

INSERT INTO "role" ("code") VALUES ('account_reader'), ('account_status_manager'), ('rider_verifier'), ('business_verifier'), ('staff_grant_manager')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code") VALUES ('accounts:read'), ('accounts:status'), ('riders:verify'), ('businesses:verify'), ('accounts:grant_staff')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("role_id", "permission_code")
SELECT role.id, grants.permission
FROM (VALUES
  ('account_reader', 'accounts:read'),
  ('account_status_manager', 'accounts:status'),
  ('rider_verifier', 'riders:verify'),
  ('business_verifier', 'businesses:verify'),
  ('staff_grant_manager', 'accounts:grant_staff')
) AS grants(role_code, permission)
JOIN "role" AS role ON role.code = grants.role_code
ON CONFLICT ("role_id", "permission_code") DO NOTHING;

COMMIT;
