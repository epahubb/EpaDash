BEGIN;

CREATE FUNCTION "preserve_issued_quote_terms"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF ROW(NEW."rate_version_id", NEW."input_snapshot", NEW."amount_minor", NEW."currency", NEW."created_at", NEW."expires_at")
       IS DISTINCT FROM
       ROW(OLD."rate_version_id", OLD."input_snapshot", OLD."amount_minor", OLD."currency", OLD."created_at", OLD."expires_at") THEN
        RAISE EXCEPTION 'Issue a new quote when quoted terms change'
            USING ERRCODE = '23514', CONSTRAINT = 'delivery_quote_terms_immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "delivery_quote_terms_immutable"
    BEFORE UPDATE OF "rate_version_id", "input_snapshot", "amount_minor", "currency", "created_at", "expires_at" ON "delivery_quote"
    FOR EACH ROW EXECUTE FUNCTION "preserve_issued_quote_terms"();

CREATE FUNCTION "preserve_delivery_reference"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."reference" IS DISTINCT FROM OLD."reference" THEN
        RAISE EXCEPTION 'Delivery reference is immutable'
            USING ERRCODE = '23514', CONSTRAINT = 'delivery_request_reference_immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "delivery_request_reference_immutable"
    BEFORE UPDATE OF "reference" ON "delivery_request"
    FOR EACH ROW EXECUTE FUNCTION "preserve_delivery_reference"();

COMMIT;
