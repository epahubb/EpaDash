BEGIN;

INSERT INTO "role" ("code") VALUES ('account_provisioner')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("role_id", "permission_code")
SELECT "id", 'accounts:provision' FROM "role" WHERE "code" = 'account_provisioner'
ON CONFLICT ("role_id", "permission_code") DO NOTHING;

DELETE FROM "role_permission"
WHERE "permission_code" = 'accounts:provision'
  AND "role_id" = (SELECT "id" FROM "role" WHERE "code" = 'admin');

CREATE TABLE "auth_provisioning_event" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "decision" TEXT NOT NULL,
    "role_code" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auth_provisioning_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auth_provisioning_event_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "auth_provisioning_event_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "auth_provisioning_event_actor_id_created_at_idx" ON "auth_provisioning_event"("actor_id", "created_at");
CREATE INDEX "auth_provisioning_event_target_id_created_at_idx" ON "auth_provisioning_event"("target_id", "created_at");

COMMIT;
