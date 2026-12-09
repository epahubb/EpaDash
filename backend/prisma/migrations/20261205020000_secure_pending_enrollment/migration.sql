UPDATE "account"
SET "credential_setup_required" = true
WHERE "email_verified_at" IS NULL
  AND "status_code" IN ('active', 'pending_verification')
  AND NOT "credential_setup_required";
