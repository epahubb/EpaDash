BEGIN;

CREATE FUNCTION "preserve_pricing_rule_version_terms"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF ROW(NEW."id", NEW."rule_code", NEW."version", NEW."currency", NEW."effective_from", NEW."configuration")
       IS DISTINCT FROM
       ROW(OLD."id", OLD."rule_code", OLD."version", OLD."currency", OLD."effective_from", OLD."configuration") THEN
        RAISE EXCEPTION 'Publish a new pricing rule version when pricing terms change'
            USING ERRCODE = '23514', CONSTRAINT = 'pricing_rule_version_terms_immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "pricing_rule_version_terms_immutable"
    BEFORE UPDATE OF "id", "rule_code", "version", "currency", "effective_from", "configuration" ON "pricing_rule_version"
    FOR EACH ROW EXECUTE FUNCTION "preserve_pricing_rule_version_terms"();

COMMIT;
