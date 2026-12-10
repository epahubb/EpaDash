-- Run with psql -v ON_ERROR_STOP=1 against a disposable migrated development database.
BEGIN;

DO $test$
DECLARE
  customer_account uuid;
  business_account uuid;
  rider_account uuid;
  replacement_account uuid;
  admin_account uuid;
  customer_id_value uuid;
  business_id_value uuid;
  rider_id_value uuid;
  replacement_rider uuid;
  reviewer_id_value uuid;
  role_id_value uuid;
  rate_id uuid;
  replacement_rate_id uuid;
  replacement_quote_id uuid;
  quote_id_value uuid;
  unused_quote uuid;
  first_delivery uuid;
  other_delivery uuid;
  original_assignment uuid;
  first_verification uuid;
  rejected_constraint text;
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
  VALUES ('replacement-' || token || '@example.test', 'Replacement fixture', 'fixture-only', 'active') RETURNING id INTO replacement_account;
  INSERT INTO account (email_normalized, display_name, password_hash, status_code)
  VALUES ('admin-' || token || '@example.test', 'Admin fixture', 'fixture-only', 'active') RETURNING id INTO admin_account;

  INSERT INTO customer (account_id) VALUES (customer_account) RETURNING id INTO customer_id_value;
  INSERT INTO business_client (designated_account_id, name, contact_email, status_code)
  VALUES (business_account, 'Business fixture', 'business@example.test', 'active') RETURNING id INTO business_id_value;
  INSERT INTO rider (account_id) VALUES (rider_account) RETURNING id INTO rider_id_value;
  INSERT INTO rider (account_id) VALUES (replacement_account) RETURNING id INTO replacement_rider;
  INSERT INTO administrator (account_id) VALUES (admin_account) RETURNING id INTO reviewer_id_value;
  INSERT INTO role (code) VALUES ('fixture-admin-' || token) RETURNING id INTO role_id_value;
  INSERT INTO permission (code) VALUES ('fixture-verification-' || token);
  INSERT INTO account_role (account_id, role_id) VALUES (admin_account, role_id_value);
  INSERT INTO role_permission (role_id, permission_code) VALUES (role_id_value, 'fixture-verification-' || token);

  INSERT INTO rider_verification (rider_id, reviewer_id, decision_code)
  VALUES (rider_id_value, reviewer_id_value, 'approved') RETURNING id INTO first_verification;
  INSERT INTO rider_verification (rider_id, reviewer_id, decision_code)
  VALUES (rider_id_value, reviewer_id_value, 'approved');
  ASSERT (SELECT count(*) FROM rider_verification WHERE rider_id = rider_id_value AND reviewer_id = reviewer_id_value) = 2,
      'rider verification decisions can be added without replacing history';
  BEGIN
    UPDATE rider_verification SET decision_code = 'rejected' WHERE id = first_verification;
    RAISE EXCEPTION 'verification history was editable';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    DELETE FROM rider_verification WHERE id = first_verification;
    RAISE EXCEPTION 'verification history was deletable';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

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

  SELECT id INTO STRICT other_delivery FROM delivery_request WHERE reference = 'BUSINESS-1-' || token;
  INSERT INTO rider_assignment (delivery_id, rider_id, assigned_by_admin_id)
  VALUES (first_delivery, rider_id_value, reviewer_id_value) RETURNING id INTO original_assignment;
  ASSERT (SELECT count(*) FROM rider_assignment
          WHERE delivery_id = first_delivery AND rider_id = rider_id_value AND assigned_by_admin_id = reviewer_id_value) = 1,
      'delivery assignment links its rider and assigning administrator';
  BEGIN
    INSERT INTO rider_assignment (delivery_id, rider_id, assigned_by_admin_id)
    VALUES (first_delivery, replacement_rider, reviewer_id_value);
    RAISE EXCEPTION 'a second active rider was accepted for the delivery';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO rider_assignment (delivery_id, rider_id, assigned_by_admin_id)
    VALUES (other_delivery, rider_id_value, reviewer_id_value);
    RAISE EXCEPTION 'a rider was allowed a second active delivery';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO rider_assignment (delivery_id, rider_id, assigned_by_admin_id, assigned_at, ended_at)
    VALUES (other_delivery, replacement_rider, reviewer_id_value, now(), now() - interval '1 minute');
    RAISE EXCEPTION 'an assignment ended before it started';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  UPDATE rider_assignment SET ended_at = now() WHERE id = original_assignment;
  INSERT INTO rider_assignment (delivery_id, rider_id, assigned_by_admin_id)
  VALUES (first_delivery, replacement_rider, reviewer_id_value);
  ASSERT (SELECT count(*) FROM rider_assignment WHERE delivery_id = first_delivery) = 2,
      'reassignment retains the previous assignment';
  INSERT INTO rider_assignment (delivery_id, rider_id, assigned_by_admin_id)
  VALUES (other_delivery, rider_id_value, reviewer_id_value);
  BEGIN
    UPDATE rider_assignment SET ended_at = NULL WHERE id = original_assignment;
    RAISE EXCEPTION 'closed assignment history was reopened';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    DELETE FROM rider_assignment WHERE id = original_assignment;
    RAISE EXCEPTION 'an assignment history row was deleted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  INSERT INTO delivery_address (delivery_id, purpose, line1, locality, latitude, longitude)
  VALUES (first_delivery, 'pickup', 'Pickup location', 'Accra', 5.6, -0.2),
         (first_delivery, 'dropoff', 'Drop-off location', 'Accra', NULL, NULL);
  ASSERT (SELECT count(*) FROM delivery_address WHERE delivery_id = first_delivery) = 2, 'distinct pickup and drop-off';

  INSERT INTO delivery_quote (rate_version_id, requested_by_account_id, business_id, input_snapshot, amount_minor, currency, expires_at)
  VALUES (rate_id, business_account, business_id_value, '{}', 2500, 'GHS', now() + interval '15 minutes')
  RETURNING id INTO unused_quote;
  BEGIN
    INSERT INTO delivery_request (reference, quote_id, placed_by_account_id, customer_id, business_id, current_status_code)
    VALUES ('BOTH-' || token, unused_quote, business_account, customer_id_value, business_id_value, 'awaiting_assignment');
    RAISE EXCEPTION 'both delivery owners accepted';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    ASSERT rejected_constraint = 'delivery_request_owner_check', 'owner check must reject a two-owner insert';
  END;
  BEGIN
    INSERT INTO delivery_request (reference, quote_id, placed_by_account_id, current_status_code)
    VALUES ('NEITHER-' || token, unused_quote, business_account, 'awaiting_assignment');
    RAISE EXCEPTION 'missing delivery owner accepted';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    ASSERT rejected_constraint = 'delivery_request_owner_check', 'owner check must reject an ownerless insert';
  END;
  BEGIN
    UPDATE delivery_request
    SET quote_id = unused_quote, placed_by_account_id = business_account, customer_id = NULL, business_id = business_id_value
    WHERE id = first_delivery;
    RAISE EXCEPTION 'delivery was reparented to a different quote and owner';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO delivery_request (reference, quote_id, placed_by_account_id, customer_id, current_status_code)
    VALUES ('WRONG-SCOPE-' || token, unused_quote, customer_account, customer_id_value, 'awaiting_assignment');
    RAISE EXCEPTION 'a booking was inserted using a quote belonging to another owner';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    DELETE FROM delivery_request WHERE id = first_delivery;
    RAISE EXCEPTION 'a booking was deleted and its quote claim released';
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
    INSERT INTO delivery_request (reference, quote_id, placed_by_account_id, business_id, current_status_code)
    VALUES ('CUSTOMER-1-' || token, unused_quote, business_account, business_id_value, 'awaiting_assignment');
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
    UPDATE delivery_address SET latitude = 91, longitude = 0 WHERE delivery_id = first_delivery AND purpose = 'dropoff';
    RAISE EXCEPTION 'out-of-range coordinates accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO delivery_address (delivery_id, purpose, line1, locality)
    VALUES (first_delivery, 'office', 'Invalid purpose', 'Accra');
    RAISE EXCEPTION 'unknown address purpose accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    UPDATE delivery_request SET reference = 'RENAMED-' || token WHERE id = first_delivery;
    RAISE EXCEPTION 'delivery reference was mutable';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    ASSERT rejected_constraint = 'delivery_request_reference_immutable';
  END;
  BEGIN
    UPDATE delivery_quote SET amount_minor = 2800, input_snapshot = '{"parcel":"changed"}' WHERE id = quote_id_value;
    RAISE EXCEPTION 'issued price and inputs were mutable';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    ASSERT rejected_constraint = 'delivery_quote_terms_immutable';
  END;
  BEGIN
    INSERT INTO delivery_quote (rate_version_id, requested_by_account_id, business_id, input_snapshot, amount_minor, currency, expires_at)
    VALUES (rate_id, business_account, business_id_value, '{}', -1, 'GHS', now() + interval '15 minutes');
    RAISE EXCEPTION 'negative quote amount accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO delivery_quote (rate_version_id, requested_by_account_id, business_id, input_snapshot, amount_minor, currency, expires_at)
    VALUES (rate_id, business_account, business_id_value, '{}', 2500, 'ghs', now() + interval '15 minutes');
    RAISE EXCEPTION 'invalid currency accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO delivery_quote (rate_version_id, requested_by_account_id, business_id, input_snapshot, amount_minor, currency, expires_at)
    VALUES (rate_id, business_account, business_id_value, '{}', 2500, 'GHS', now());
    RAISE EXCEPTION 'invalid quote expiry accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE pricing_rule_version SET configuration = '{"baseFareMinor":3100}' WHERE id = rate_id;
    RAISE EXCEPTION 'referenced pricing rule configuration was mutable';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    ASSERT rejected_constraint = 'pricing_rule_version_terms_immutable';
  END;
  BEGIN
    UPDATE pricing_rule_version SET currency = 'USD' WHERE id = rate_id;
    RAISE EXCEPTION 'referenced pricing rule currency was mutable';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS rejected_constraint = CONSTRAINT_NAME;
    ASSERT rejected_constraint = 'pricing_rule_version_terms_immutable';
  END;

  INSERT INTO pricing_rule_version (rule_code, version, currency, effective_from, configuration)
  VALUES ('fixture-' || token, 2, 'GHS', now(), '{"baseFareMinor":3100}') RETURNING id INTO replacement_rate_id;
  UPDATE pricing_rule_version SET retired_at = now() + interval '1 minute' WHERE id = rate_id;
  INSERT INTO delivery_quote (rate_version_id, requested_by_account_id, business_id, input_snapshot, amount_minor, currency, expires_at)
  VALUES (replacement_rate_id, business_account, business_id_value, '{}', 3100, 'GHS', now() + interval '15 minutes')
  RETURNING id INTO replacement_quote_id;
  ASSERT EXISTS (
    SELECT 1 FROM delivery_request d
    JOIN delivery_quote q ON q.id = d.quote_id
    JOIN pricing_rule_version r ON r.id = q.rate_version_id
    WHERE d.id = other_delivery AND r.id = rate_id AND r.version = 1
      AND r.currency = 'GHS' AND r.configuration = '{}'::jsonb AND r.retired_at IS NOT NULL
      AND q.amount_minor = 2500
  ), 'existing quote must retain its retired rate version and original pricing basis';
  ASSERT EXISTS (
    SELECT 1 FROM delivery_quote
    WHERE id = replacement_quote_id AND rate_version_id = replacement_rate_id AND amount_minor = 3100
  ), 'a new quote can use the replacement rate version';

  RAISE NOTICE 'Verified identity, assignment, booking, address and pricing-history constraints';
END;
$test$;

ROLLBACK;
