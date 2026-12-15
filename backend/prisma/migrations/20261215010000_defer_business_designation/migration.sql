BEGIN;

CREATE TABLE "auth_business_invitation" (
    "account_id" UUID NOT NULL,
    "company_name" TEXT NOT NULL,
    "contact_email" TEXT NOT NULL,
    CONSTRAINT "auth_business_invitation_pkey" PRIMARY KEY ("account_id"),
    CONSTRAINT "auth_business_invitation_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Convert pending designations created by the previous local authentication build.
INSERT INTO "auth_business_invitation" ("account_id", "company_name", "contact_email")
SELECT business."designated_account_id", business."name", business."contact_email"
FROM "business_client" AS business
WHERE business."status_code" = 'pending_verification'
  AND EXISTS (
      SELECT 1 FROM "auth_provisioning_event" AS event
      WHERE event."target_id" = business."designated_account_id"
        AND event."decision" = 'invited' AND event."role_code" = 'business'
  );

-- Required booking and quote references prevent removing any business with history.
DELETE FROM "business_client" AS business
USING "auth_business_invitation" AS invitation
WHERE business."designated_account_id" = invitation."account_id"
  AND business."status_code" = 'pending_verification';

DELETE FROM "account_role" AS grant_record
USING "auth_business_invitation" AS invitation, "role" AS role
WHERE grant_record."account_id" = invitation."account_id"
  AND grant_record."role_id" = role."id" AND role."code" = 'business'
  AND NOT EXISTS (SELECT 1 FROM "business_client" AS business WHERE business."designated_account_id" = invitation."account_id");

COMMIT;
