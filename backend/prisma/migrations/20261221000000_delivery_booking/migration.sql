BEGIN;

ALTER TABLE "delivery_request" ADD COLUMN "instructions" TEXT;
ALTER TABLE "delivery_request" ADD CONSTRAINT "delivery_request_instructions_length"
  CHECK ("instructions" IS NULL OR char_length("instructions") <= 500);

CREATE TABLE "parcel" (
  "delivery_id" UUID PRIMARY KEY REFERENCES "delivery_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "weight_grams" INTEGER,
  "length_cm" INTEGER,
  "width_cm" INTEGER,
  "height_cm" INTEGER,
  CONSTRAINT "parcel_category_check" CHECK ("category" IN ('documents', 'general', 'fragile')),
  CONSTRAINT "parcel_description_check" CHECK (char_length(btrim("description")) BETWEEN 1 AND 255),
  CONSTRAINT "parcel_weight_check" CHECK ("weight_grams" IS NULL OR "weight_grams" > 0),
  CONSTRAINT "parcel_dimensions_check" CHECK (num_nonnulls("length_cm", "width_cm", "height_cm") IN (0,3)
    AND ("length_cm" IS NULL OR ("length_cm" > 0 AND "width_cm" > 0 AND "height_cm" > 0)))
);

CREATE TABLE "delivery_contact" (
  "delivery_id" UUID NOT NULL REFERENCES "delivery_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "purpose" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  CONSTRAINT "delivery_contact_pkey" PRIMARY KEY ("delivery_id", "purpose"),
  CONSTRAINT "delivery_contact_purpose_check" CHECK ("purpose" IN ('sender','recipient')),
  CONSTRAINT "delivery_contact_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 255),
  CONSTRAINT "delivery_contact_phone_check" CHECK ("phone" ~ '^[+][1-9][0-9]{6,14}$')
);

CREATE TABLE "delivery_payment" (
  "delivery_id" UUID PRIMARY KEY REFERENCES "delivery_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "method" TEXT NOT NULL,
  "amount_minor" BIGINT NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "collection_state" TEXT NOT NULL,
  "collected_at" TIMESTAMPTZ(6),
  CONSTRAINT "delivery_payment_method_check" CHECK ("method" IN ('cash','online')),
  CONSTRAINT "delivery_payment_amount_check" CHECK ("amount_minor" >= 0),
  CONSTRAINT "delivery_payment_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "delivery_payment_state_check" CHECK (
    ("collection_state" = 'pending' AND "collected_at" IS NULL) OR
    ("collection_state" = 'collected' AND "collected_at" IS NOT NULL)
  )
);

CREATE TABLE "delivery_status_event" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "delivery_id" UUID NOT NULL REFERENCES "delivery_request"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "assignment_id" UUID,
  "actor_account_id" UUID NOT NULL REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "sequence_no" INTEGER NOT NULL,
  "status_code" TEXT NOT NULL,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL,
  "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_status_event_delivery_id_assignment_id_fkey" FOREIGN KEY ("delivery_id","assignment_id")
    REFERENCES "rider_assignment"("delivery_id","id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "delivery_status_event_sequence_check" CHECK ("sequence_no" > 0),
  CONSTRAINT "delivery_status_event_status_check" CHECK (char_length(btrim("status_code")) > 0)
);
CREATE UNIQUE INDEX "delivery_status_event_delivery_id_sequence_no_key" ON "delivery_status_event"("delivery_id","sequence_no");
CREATE UNIQUE INDEX "delivery_status_event_delivery_id_id_key" ON "delivery_status_event"("delivery_id","id");
CREATE INDEX "delivery_status_event_actor_account_id_idx" ON "delivery_status_event"("actor_account_id");
CREATE INDEX "delivery_status_event_delivery_id_assignment_id_idx" ON "delivery_status_event"("delivery_id","assignment_id");

CREATE TABLE "notification_event" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "status_event_id" UUID NOT NULL REFERENCES "delivery_status_event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "event_code" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMPTZ(6),
  CONSTRAINT "notification_event_code_check" CHECK (char_length(btrim("event_code")) > 0)
);
CREATE UNIQUE INDEX "notification_event_status_event_id_event_code_key" ON "notification_event"("status_event_id", "event_code");
CREATE INDEX "notification_event_pending_idx" ON "notification_event"("created_at", "id") WHERE "processed_at" IS NULL;

CREATE TABLE "idempotency_record" (
  "account_id" UUID NOT NULL REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "operation" TEXT NOT NULL,
  "request_key" TEXT NOT NULL,
  "request_hash" TEXT NOT NULL,
  "response_status" INTEGER NOT NULL,
  "response_body" JSONB NOT NULL,
  "resource_reference" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "idempotency_record_pkey" PRIMARY KEY ("account_id","operation","request_key"),
  CONSTRAINT "idempotency_record_key_check" CHECK (char_length("request_key") BETWEEN 1 AND 128),
  CONSTRAINT "idempotency_record_hash_check" CHECK ("request_hash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "idempotency_record_response_check" CHECK ("response_status" BETWEEN 200 AND 299),
  CONSTRAINT "idempotency_record_expiry_check" CHECK ("expires_at" > "created_at")
);
CREATE INDEX "idempotency_record_expires_at_idx" ON "idempotency_record"("expires_at");

CREATE FUNCTION reject_booking_snapshot_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Accepted booking snapshots and status history are immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER delivery_address_immutable BEFORE UPDATE OR DELETE ON "delivery_address"
  FOR EACH ROW EXECUTE FUNCTION reject_booking_snapshot_mutation();
CREATE TRIGGER parcel_immutable BEFORE UPDATE OR DELETE ON "parcel"
  FOR EACH ROW EXECUTE FUNCTION reject_booking_snapshot_mutation();
CREATE TRIGGER delivery_status_event_append_only BEFORE UPDATE OR DELETE ON "delivery_status_event"
  FOR EACH ROW EXECUTE FUNCTION reject_booking_snapshot_mutation();

CREATE FUNCTION enforce_delivery_payment_terms() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  quote_amount BIGINT;
  quote_currency CHAR(3);
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Delivery payment records cannot be deleted' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.delivery_id, NEW.method, NEW.amount_minor, NEW.currency)
    IS DISTINCT FROM (OLD.delivery_id, OLD.method, OLD.amount_minor, OLD.currency) THEN
    RAISE EXCEPTION 'Accepted delivery payment terms are immutable' USING ERRCODE = '23514';
  END IF;
  SELECT q.amount_minor, q.currency INTO quote_amount, quote_currency
  FROM "delivery_request" d JOIN "delivery_quote" q ON q.id=d.quote_id WHERE d.id=NEW.delivery_id;
  IF NOT FOUND OR (NEW.amount_minor, NEW.currency) IS DISTINCT FROM (quote_amount, quote_currency) THEN
    RAISE EXCEPTION 'Delivery payment must match accepted quote' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_payment_terms_immutable BEFORE INSERT OR UPDATE OR DELETE ON "delivery_payment"
  FOR EACH ROW EXECUTE FUNCTION enforce_delivery_payment_terms();

INSERT INTO "role" ("code") VALUES ('dispatch_staff') ON CONFLICT ("code") DO NOTHING;
INSERT INTO "permission" ("code") VALUES ('dispatch:manage') ON CONFLICT ("code") DO NOTHING;
INSERT INTO "role_permission" ("role_id", "permission_code")
SELECT "id", 'dispatch:manage' FROM "role" WHERE "code" = 'dispatch_staff'
ON CONFLICT ("role_id", "permission_code") DO NOTHING;
COMMIT;
