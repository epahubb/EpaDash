BEGIN;

-- CreateEnum
CREATE TYPE "AuthChallengePurpose" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');

-- AlterTable
ALTER TABLE "account" ADD COLUMN     "credential_setup_required" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "email_verified_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "auth_session" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "access_hash" TEXT NOT NULL,
    "access_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "refresh_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_refresh_token" (
    "token_hash" TEXT NOT NULL,
    "session_id" UUID NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_refresh_token_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "auth_challenge" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "purpose" "AuthChallengePurpose" NOT NULL,
    "email_normalized" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_challenge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_session_access_hash_key" ON "auth_session"("access_hash");

-- CreateIndex
CREATE INDEX "auth_session_account_id_revoked_at_idx" ON "auth_session"("account_id", "revoked_at");

-- CreateIndex
CREATE INDEX "auth_session_refresh_expires_at_idx" ON "auth_session"("refresh_expires_at");

-- CreateIndex
CREATE INDEX "auth_refresh_token_session_id_idx" ON "auth_refresh_token"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_challenge_token_hash_key" ON "auth_challenge"("token_hash");

-- CreateIndex
CREATE INDEX "auth_challenge_account_id_purpose_consumed_at_idx" ON "auth_challenge"("account_id", "purpose", "consumed_at");

-- CreateIndex
CREATE INDEX "auth_challenge_expires_at_idx" ON "auth_challenge"("expires_at");

-- AddForeignKey
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_refresh_token" ADD CONSTRAINT "auth_refresh_token_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "auth_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_challenge" ADD CONSTRAINT "auth_challenge_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auth_session"
  ADD CONSTRAINT "auth_session_valid_expiry"
  CHECK ("access_expires_at" > "created_at" AND "access_expires_at" <= "refresh_expires_at");

ALTER TABLE "auth_challenge"
  ADD CONSTRAINT "auth_challenge_valid_expiry" CHECK ("expires_at" > "created_at");

INSERT INTO "role" ("code") VALUES ('customer'), ('rider'), ('business'), ('admin')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permission" ("code") VALUES ('accounts:provision')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("role_id", "permission_code")
SELECT "id", 'accounts:provision' FROM "role" WHERE "code" = 'admin'
ON CONFLICT ("role_id", "permission_code") DO NOTHING;
COMMIT;
