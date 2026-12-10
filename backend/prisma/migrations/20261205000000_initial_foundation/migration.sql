BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "account" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email_normalized" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "status_code" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "phone" TEXT,

    CONSTRAINT "customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rider" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT false,
    "availability_updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_client" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "designated_account_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contact_email" TEXT NOT NULL,
    "status_code" TEXT NOT NULL,

    CONSTRAINT "business_client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "administrator" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,

    CONSTRAINT "administrator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permission" (
    "code" TEXT NOT NULL,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "account_role" (
    "account_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,

    CONSTRAINT "account_role_pkey" PRIMARY KEY ("account_id","role_id")
);

-- CreateTable
CREATE TABLE "role_permission" (
    "role_id" UUID NOT NULL,
    "permission_code" TEXT NOT NULL,

    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("role_id","permission_code")
);

-- CreateTable
CREATE TABLE "rider_verification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rider_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "decision_code" TEXT NOT NULL,
    "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,

    CONSTRAINT "rider_verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pricing_rule_version" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rule_code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "retired_at" TIMESTAMPTZ(6),
    "configuration" JSONB NOT NULL,

    CONSTRAINT "pricing_rule_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_quote" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rate_version_id" UUID NOT NULL,
    "requested_by_account_id" UUID NOT NULL,
    "customer_id" UUID,
    "business_id" UUID,
    "input_snapshot" JSONB NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "delivery_quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_request" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" TEXT NOT NULL,
    "quote_id" UUID NOT NULL,
    "placed_by_account_id" UUID NOT NULL,
    "customer_id" UUID,
    "business_id" UUID,
    "current_status_code" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_address" (
    "delivery_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "line1" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "latitude" DECIMAL(65,30),
    "longitude" DECIMAL(65,30),

    CONSTRAINT "delivery_address_pkey" PRIMARY KEY ("delivery_id","purpose")
);

-- CreateTable
CREATE TABLE "rider_assignment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "delivery_id" UUID NOT NULL,
    "rider_id" UUID NOT NULL,
    "assigned_by_admin_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),

    CONSTRAINT "rider_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_email_normalized_key" ON "account"("email_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "customer_account_id_key" ON "customer"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "rider_account_id_key" ON "rider"("account_id");

-- CreateIndex
CREATE INDEX "business_client_designated_account_id_idx" ON "business_client"("designated_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "administrator_account_id_key" ON "administrator"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "role_code_key" ON "role"("code");

-- CreateIndex
CREATE INDEX "account_role_role_id_idx" ON "account_role"("role_id");

-- CreateIndex
CREATE INDEX "role_permission_permission_code_idx" ON "role_permission"("permission_code");

-- CreateIndex
CREATE INDEX "rider_verification_rider_id_decided_at_id_idx" ON "rider_verification"("rider_id", "decided_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "rider_verification_reviewer_id_idx" ON "rider_verification"("reviewer_id");

-- CreateIndex
CREATE UNIQUE INDEX "pricing_rule_version_rule_code_version_key" ON "pricing_rule_version"("rule_code", "version");

-- CreateIndex
CREATE INDEX "delivery_quote_expires_at_idx" ON "delivery_quote"("expires_at");

-- CreateIndex
CREATE INDEX "delivery_quote_rate_version_id_idx" ON "delivery_quote"("rate_version_id");

-- CreateIndex
CREATE INDEX "delivery_quote_requested_by_account_id_idx" ON "delivery_quote"("requested_by_account_id");

-- CreateIndex
CREATE INDEX "delivery_quote_customer_id_idx" ON "delivery_quote"("customer_id");

-- CreateIndex
CREATE INDEX "delivery_quote_business_id_idx" ON "delivery_quote"("business_id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_request_reference_key" ON "delivery_request"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_request_quote_id_key" ON "delivery_request"("quote_id");

-- CreateIndex
CREATE INDEX "delivery_request_customer_id_created_at_id_idx" ON "delivery_request"("customer_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "delivery_request_business_id_created_at_id_idx" ON "delivery_request"("business_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "delivery_request_current_status_code_created_at_id_idx" ON "delivery_request"("current_status_code", "created_at", "id");

-- CreateIndex
CREATE INDEX "delivery_request_placed_by_account_id_idx" ON "delivery_request"("placed_by_account_id");

-- CreateIndex
CREATE INDEX "rider_assignment_rider_id_ended_at_assigned_at_idx" ON "rider_assignment"("rider_id", "ended_at", "assigned_at");

-- CreateIndex
CREATE INDEX "rider_assignment_assigned_by_admin_id_idx" ON "rider_assignment"("assigned_by_admin_id");

-- CreateIndex
CREATE UNIQUE INDEX "rider_assignment_delivery_id_id_key" ON "rider_assignment"("delivery_id", "id");

-- AddForeignKey
ALTER TABLE "customer" ADD CONSTRAINT "customer_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider" ADD CONSTRAINT "rider_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_client" ADD CONSTRAINT "business_client_designated_account_id_fkey" FOREIGN KEY ("designated_account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "administrator" ADD CONSTRAINT "administrator_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_role" ADD CONSTRAINT "account_role_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_role" ADD CONSTRAINT "account_role_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_permission_code_fkey" FOREIGN KEY ("permission_code") REFERENCES "permission"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_verification" ADD CONSTRAINT "rider_verification_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "rider"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rider_verification" ADD CONSTRAINT "rider_verification_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "administrator"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_quote" ADD CONSTRAINT "delivery_quote_rate_version_id_fkey" FOREIGN KEY ("rate_version_id") REFERENCES "pricing_rule_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_quote" ADD CONSTRAINT "delivery_quote_requested_by_account_id_fkey" FOREIGN KEY ("requested_by_account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_quote" ADD CONSTRAINT "delivery_quote_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_quote" ADD CONSTRAINT "delivery_quote_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "business_client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_request" ADD CONSTRAINT "delivery_request_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "delivery_quote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_request" ADD CONSTRAINT "delivery_request_placed_by_account_id_fkey" FOREIGN KEY ("placed_by_account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_request" ADD CONSTRAINT "delivery_request_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_request" ADD CONSTRAINT "delivery_request_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "business_client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_address" ADD CONSTRAINT "delivery_address_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "delivery_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_assignment" ADD CONSTRAINT "rider_assignment_delivery_id_fkey" FOREIGN KEY ("delivery_id") REFERENCES "delivery_request"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rider_assignment" ADD CONSTRAINT "rider_assignment_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "rider"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "rider_assignment" ADD CONSTRAINT "rider_assignment_assigned_by_admin_id_fkey" FOREIGN KEY ("assigned_by_admin_id") REFERENCES "administrator"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Business and shipment rules that Prisma's datamodel cannot express.
ALTER TABLE "account"
    ADD CONSTRAINT "account_email_normalized_check"
    CHECK ("email_normalized" = lower(btrim("email_normalized")) AND length("email_normalized") > 0);

ALTER TABLE "pricing_rule_version"
    ADD CONSTRAINT "pricing_rule_version_number_check" CHECK ("version" > 0),
    ADD CONSTRAINT "pricing_rule_version_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "pricing_rule_version_interval_check"
        CHECK ("retired_at" IS NULL OR "retired_at" > "effective_from");

ALTER TABLE "delivery_quote"
    ADD CONSTRAINT "delivery_quote_owner_check" CHECK (num_nonnulls("customer_id", "business_id") = 1),
    ADD CONSTRAINT "delivery_quote_amount_check" CHECK ("amount_minor" >= 0),
    ADD CONSTRAINT "delivery_quote_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
    ADD CONSTRAINT "delivery_quote_expiry_check" CHECK ("expires_at" > "created_at");

ALTER TABLE "delivery_request"
    ADD CONSTRAINT "delivery_request_owner_check" CHECK (num_nonnulls("customer_id", "business_id") = 1),
    ADD CONSTRAINT "delivery_request_reference_check" CHECK (length(btrim("reference")) > 0);

ALTER TABLE "delivery_address"
    ADD CONSTRAINT "delivery_address_purpose_check" CHECK ("purpose" IN ('pickup', 'dropoff')),
    ADD CONSTRAINT "delivery_address_coordinate_pair_check" CHECK (num_nonnulls("latitude", "longitude") IN (0, 2)),
    ADD CONSTRAINT "delivery_address_coordinate_range_check"
        CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180);

-- The placement account and nullable owner columns must match the accepted quote.
-- Preserve quote scope once issued so later customer or business operations cannot rewrite it.
CREATE FUNCTION "prevent_quote_scope_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF ROW(NEW."requested_by_account_id", NEW."customer_id", NEW."business_id")
       IS DISTINCT FROM ROW(OLD."requested_by_account_id", OLD."customer_id", OLD."business_id") THEN
        RAISE EXCEPTION 'Quote owner and requesting account are immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "delivery_quote_scope_immutable"
    BEFORE UPDATE OF "requested_by_account_id", "customer_id", "business_id" ON "delivery_quote"
    FOR EACH ROW EXECUTE FUNCTION "prevent_quote_scope_change"();

CREATE FUNCTION "check_delivery_quote_scope"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    quote_scope "delivery_quote"%ROWTYPE;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF ROW(NEW."quote_id", NEW."placed_by_account_id", NEW."customer_id", NEW."business_id")
           IS DISTINCT FROM ROW(OLD."quote_id", OLD."placed_by_account_id", OLD."customer_id", OLD."business_id") THEN
            RAISE EXCEPTION 'Accepted quote, placing account and delivery owner are immutable' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    -- Let the named ownership CHECK report invalid cardinality.
    IF num_nonnulls(NEW."customer_id", NEW."business_id") <> 1 THEN
        RETURN NEW;
    END IF;
    SELECT * INTO quote_scope FROM "delivery_quote" WHERE "id" = NEW."quote_id" FOR KEY SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Accepted quote does not exist' USING ERRCODE = '23503', CONSTRAINT = 'delivery_request_quote_id_fkey';
    END IF;
    IF ROW(NEW."placed_by_account_id", NEW."customer_id", NEW."business_id")
       IS DISTINCT FROM ROW(quote_scope."requested_by_account_id", quote_scope."customer_id", quote_scope."business_id") THEN
        RAISE EXCEPTION 'Delivery owner and placing account must match the quote' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "delivery_request_quote_scope"
    BEFORE INSERT OR UPDATE OF "quote_id", "placed_by_account_id", "customer_id", "business_id" ON "delivery_request"
    FOR EACH ROW EXECUTE FUNCTION "check_delivery_quote_scope"();

CREATE FUNCTION "prevent_record_removal"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% does not permit % through ordinary record writes', TG_TABLE_NAME, TG_OP USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER "delivery_request_preserve_quote_claim"
    BEFORE DELETE ON "delivery_request"
    FOR EACH ROW EXECUTE FUNCTION "prevent_record_removal"();

CREATE TRIGGER "rider_verification_append_only"
    BEFORE UPDATE OR DELETE ON "rider_verification"
    FOR EACH ROW EXECUTE FUNCTION "prevent_record_removal"();

ALTER TABLE "rider_assignment"
    ADD CONSTRAINT "rider_assignment_end_time_check"
        CHECK ("ended_at" IS NULL OR "ended_at" >= "assigned_at");

CREATE UNIQUE INDEX "rider_assignment_one_active_per_delivery"
    ON "rider_assignment" ("delivery_id") WHERE "ended_at" IS NULL;
CREATE UNIQUE INDEX "rider_assignment_one_active_per_rider"
    ON "rider_assignment" ("rider_id") WHERE "ended_at" IS NULL;

CREATE FUNCTION "preserve_rider_assignment_history"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF ROW(NEW."id", NEW."delivery_id", NEW."rider_id", NEW."assigned_by_admin_id", NEW."assigned_at")
       IS DISTINCT FROM ROW(OLD."id", OLD."delivery_id", OLD."rider_id", OLD."assigned_by_admin_id", OLD."assigned_at")
       OR (OLD."ended_at" IS NOT NULL AND NEW."ended_at" IS DISTINCT FROM OLD."ended_at") THEN
        RAISE EXCEPTION 'Preserve existing assignment history and append a replacement' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "rider_assignment_preserve_history"
    BEFORE UPDATE ON "rider_assignment"
    FOR EACH ROW EXECUTE FUNCTION "preserve_rider_assignment_history"();

CREATE TRIGGER "rider_assignment_preserve_history_on_delete"
    BEFORE DELETE ON "rider_assignment"
    FOR EACH ROW EXECUTE FUNCTION "prevent_record_removal"();

COMMIT;
