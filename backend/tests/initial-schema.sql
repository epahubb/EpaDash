-- Run with psql -v ON_ERROR_STOP=1 against a disposable migrated development database.
BEGIN;

DO $test$
DECLARE
  customer_account uuid;
  business_account uuid;
  rider_account uuid;
  admin_account uuid;
  customer_id_value uuid;
  business_id_value uuid;
  rider_id_value uuid;
  reviewer_id_value uuid;
  role_id_value uuid;
  rate_id uuid;
  quote_id_value uuid;
  first_delivery uuid;
  token text := gen_random_uuid()::text;
  n integer;
BEGIN
  INSERT INTO account (email_normalized, display_name, password_hash, status_code)
  VALUES ('customer-' || token || '@example.test', 'Customer fixture', 'fixture-only', 'active') RETURNING id INTO customer_account;
  INSERT INTO account (email_normalized, display_name, password_hash, status_code)
  VALUES ('business-' || token || '@example.test', 'Business fixture', 'fixture-only', 'active') RETURNING id INTO business_account;
  INSERT INTO account (email_normalized, display_name, password_hash, status_code)
  VALUES ('rider-' || token || '@example.test', 'Rider fixture', 'fixture-only', 'active') RETURNING id INTO rider_account;
  INSERT INTO account (email_normalized, display_name, password_hash, status_code)
  VALUES ('admin-' || token || '@example.test', 'Admin fixture', 'fixture-only', 'active') RETURNING id INTO admin_account;

  INSERT INTO customer (account_id) VALUES (customer_account) RETURNING id INTO customer_id_value;
  INSERT INTO business_client (designated_account_id, name, contact_email, status_code)
  VALUES (business_account, 'Business fixture', 'business@example.test', 'active') RETURNING id INTO business_id_value;
  INSERT INTO rider (account_id) VALUES (rider_account) RETURNING id INTO rider_id_value;
  INSERT INTO administrator (account_id) VALUES (admin_account) RETURNING id INTO reviewer_id_value;
  INSERT INTO role (code) VALUES ('fixture-admin-' || token) RETURNING id INTO role_id_value;
  INSERT INTO permission (code) VALUES ('fixture-verification-' || token);
  INSERT INTO account_role (account_id, role_id) VALUES (admin_account, role_id_value);
  INSERT INTO role_permission (role_id, permission_code) VALUES (role_id_value, 'fixture-verification-' || token);

  INSERT INTO rider_verification (rider_id, reviewer_id, decision_code)
  VALUES (rider_id_value, reviewer_id_value, 'approved');
  ASSERT (SELECT count(*) FROM rider_verification WHERE rider_id = rider_id_value AND reviewer_id = reviewer_id_value) = 1,
      'rider verification has the expected reviewer and rider';

  INSERT INTO pricing_rule_version (rule_code, version, currency, effective_from, configuration)
  VALUES ('fixture-' || token, 1, 'GHS', now(), '{}') RETURNING id INTO rate_id;

  FOR n IN 1..2 LOOP
    INSERT INTO delivery_quote (rate_version_id, requested_by_account_id, customer_id, input_snapshot, amount_minor, currency, expires_at)
    VALUES (rate_id, customer_account, customer_id_value, '{}', 2500, 'GHS', now() + interval '15 minutes')
    RETURNING id INTO quote_id_value;
    INSERT INTO delivery_request (reference, quote_id, placed_by_account_id, customer_id, current_status_code)
    VALUES ('CUSTOMER-' || n || '-' || token, quote_id_value, customer_account, customer_id_value, 'awaiting_assignment')
    RETURNING id INTO first_delivery;

    INSERT INTO delivery_quote (rate_version_id, requested_by_account_id, business_id, input_snapshot, amount_minor, currency, expires_at)
    VALUES (rate_id, business_account, business_id_value, '{}', 2500, 'GHS', now() + interval '15 minutes')
    RETURNING id INTO quote_id_value;
    INSERT INTO delivery_request (reference, quote_id, placed_by_account_id, business_id, current_status_code)
    VALUES ('BUSINESS-' || n || '-' || token, quote_id_value, business_account, business_id_value, 'awaiting_assignment');
  END LOOP;
  ASSERT (SELECT count(*) FROM delivery_request WHERE customer_id = customer_id_value) = 2, 'customer must support multiple deliveries';
  ASSERT (SELECT count(*) FROM delivery_request WHERE business_id = business_id_value) = 2, 'business must support multiple deliveries';

  INSERT INTO delivery_address (delivery_id, purpose, line1, locality, latitude, longitude)
  VALUES (first_delivery, 'pickup', 'Pickup location', 'Accra', 5.6, -0.2),
         (first_delivery, 'dropoff', 'Drop-off location', 'Accra', NULL, NULL);
  ASSERT (SELECT count(*) FROM delivery_address WHERE delivery_id = first_delivery) = 2, 'distinct pickup and drop-off';

  BEGIN
    UPDATE delivery_request SET business_id = business_id_value WHERE id = first_delivery;
    RAISE EXCEPTION 'both delivery owners accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    UPDATE delivery_request SET customer_id = NULL WHERE id = first_delivery;
    RAISE EXCEPTION 'missing delivery owner accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO rider_verification (rider_id, reviewer_id, decision_code)
    VALUES (gen_random_uuid(), reviewer_id_value, 'approved');
    RAISE EXCEPTION 'unknown rider accepted';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;
  BEGIN
    UPDATE delivery_request SET reference = 'CUSTOMER-1-' || token WHERE id = first_delivery;
    RAISE EXCEPTION 'duplicate delivery reference accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO delivery_request (reference, quote_id, placed_by_account_id, business_id, current_status_code)
    VALUES ('REPLAY-' || token, quote_id_value, business_account, business_id_value, 'awaiting_assignment');
    RAISE EXCEPTION 'quote reused by another delivery';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
  BEGIN
    UPDATE delivery_request SET placed_by_account_id = admin_account WHERE id = first_delivery;
    RAISE EXCEPTION 'different placing account accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    UPDATE delivery_quote SET requested_by_account_id = admin_account WHERE id = quote_id_value;
    RAISE EXCEPTION 'quote requesting account was mutable';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO delivery_address (delivery_id, purpose, line1, locality)
    VALUES (first_delivery, 'pickup', 'Duplicate pickup', 'Accra');
    RAISE EXCEPTION 'duplicate pickup accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
  BEGIN
    UPDATE delivery_address SET latitude = 5, longitude = NULL WHERE delivery_id = first_delivery AND purpose = 'dropoff';
    RAISE EXCEPTION 'unpaired coordinates accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    UPDATE delivery_quote SET expires_at = created_at WHERE id = quote_id_value;
    RAISE EXCEPTION 'invalid quote expiry accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  RAISE NOTICE 'Verified account/role and verification relationships, repeat bookings, owner checks, references, quote uniqueness, and addresses';
END;
$test$;

ROLLBACK;
