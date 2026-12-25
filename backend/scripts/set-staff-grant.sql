\set ON_ERROR_STOP on
BEGIN;

-- The restricted database operator supplies the actor, target, one staff role and reason.
CREATE TEMP TABLE staff_grant_request (
  actor_id UUID NOT NULL,
  target_id UUID NOT NULL,
  role_id UUID NOT NULL,
  role_code TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('grant', 'revoke')),
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 1 AND 255),
  CHECK (actor_id <> target_id)
) ON COMMIT DROP;

SELECT id FROM account
WHERE id IN (:'actor_id'::UUID, :'target_id'::UUID)
ORDER BY id FOR UPDATE;

INSERT INTO staff_grant_request
VALUES (
  (SELECT account.id FROM account
   JOIN administrator ON administrator.account_id = account.id
   JOIN account_role ON account_role.account_id = account.id
   JOIN role ON role.id = account_role.role_id AND role.code = 'admin'
   WHERE account.id = :'actor_id'::UUID AND account.status_code = 'active'
     AND account.email_verified_at IS NOT NULL AND NOT account.credential_setup_required
     AND EXISTS (
       SELECT 1 FROM account_role AS actor_grant
       JOIN role_permission ON role_permission.role_id = actor_grant.role_id
       WHERE actor_grant.account_id = account.id AND role_permission.permission_code = 'accounts:grant_staff'
     )),
  (SELECT account.id FROM account
   JOIN administrator ON administrator.account_id = account.id
   JOIN account_role ON account_role.account_id = account.id
   JOIN role ON role.id = account_role.role_id AND role.code = 'admin'
   WHERE account.id = :'target_id'::UUID),
  (SELECT id FROM role WHERE code = :'role_code'
   AND code IN ('account_reader', 'account_status_manager', 'rider_verifier', 'business_verifier', 'business_status_manager', 'dispatch_staff')),
  :'role_code', :'operation', :'reason'
);

WITH applied AS (
  INSERT INTO account_role (account_id, role_id)
  SELECT target_id, role_id FROM staff_grant_request WHERE operation = 'grant'
  ON CONFLICT DO NOTHING
  RETURNING account_id
)
INSERT INTO account_audit_event (actor_id, target_type, target_id, action, decision, reason, request_id, database_operator)
SELECT request.actor_id, 'account', applied.account_id, 'grant.assigned', request.role_code, request.reason, gen_random_uuid(), session_user
FROM applied CROSS JOIN staff_grant_request request;

WITH applied AS (
  DELETE FROM account_role
  USING staff_grant_request request
  WHERE request.operation = 'revoke'
    AND account_role.account_id = request.target_id AND account_role.role_id = request.role_id
  RETURNING account_role.account_id
)
INSERT INTO account_audit_event (actor_id, target_type, target_id, action, decision, reason, request_id, database_operator)
SELECT request.actor_id, 'account', applied.account_id, 'grant.revoked', request.role_code, request.reason, gen_random_uuid(), session_user
FROM applied CROSS JOIN staff_grant_request request;

COMMIT;
