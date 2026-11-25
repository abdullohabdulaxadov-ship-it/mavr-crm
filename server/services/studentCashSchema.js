'use strict';
// Explicit, additive migration only. Importing this string never connects to a DB.
// Apply before enabling writers; never invoke from a profile GET.
module.exports = `
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('study-group-writes'));
CREATE TABLE IF NOT EXISTS study_cash_intents (
    actor_id text NOT NULL, intent_key uuid NOT NULL, operation text NOT NULL,
    student_id text NOT NULL, payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),
    result jsonb, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,intent_key)
);
CREATE TABLE IF NOT EXISTS study_refund_requests (
    id uuid PRIMARY KEY, original_payment_id bigint NOT NULL REFERENCES study_ledger(id) ON DELETE RESTRICT,
    student_id text NOT NULL, group_id text NOT NULL, member_id text NOT NULL,
    amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 100000000), reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),
    requested_by text NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
    state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
    revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
    decided_by text, decided_at timestamptz, decision_reason text,
    CHECK((state='pending' AND decided_by IS NULL AND decided_at IS NULL)
        OR (state<>'pending' AND length(decided_by)>0 AND decided_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS study_refunds_original ON study_refund_requests(original_payment_id);
CREATE TABLE IF NOT EXISTS study_cash_operations (
    ledger_id bigint PRIMARY KEY REFERENCES study_ledger(id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK(kind IN ('payment','debit','refund')), actor_id text NOT NULL CHECK(length(actor_id)>0),
    original_payment_id bigint REFERENCES study_ledger(id) ON DELETE RESTRICT,
    refund_request_id uuid UNIQUE REFERENCES study_refund_requests(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK((kind='refund' AND original_payment_id IS NOT NULL AND refund_request_id IS NOT NULL)
        OR (kind<>'refund' AND original_payment_id IS NULL AND refund_request_id IS NULL))
);
CREATE TABLE IF NOT EXISTS study_receipts (
    id uuid PRIMARY KEY, payment_ledger_id bigint NOT NULL UNIQUE REFERENCES study_ledger(id) ON DELETE RESTRICT,
    snapshot_version integer NOT NULL CHECK(snapshot_version > 0), snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
    snapshot_hash text NOT NULL CHECK(snapshot_hash ~ '^[a-f0-9]{64}$'), created_at timestamptz NOT NULL DEFAULT now()
);
-- Future parent-Telegram delivery intent. This migration alone never sends.
-- Rows are created only for payments made while task9ReceiptDelivery is ON.
CREATE TABLE IF NOT EXISTS study_receipt_deliveries (
    receipt_id uuid PRIMARY KEY REFERENCES study_receipts(id) ON DELETE RESTRICT,
    student_id text NOT NULL REFERENCES students(id) ON DELETE RESTRICT,
    state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','held','sending','accepted','unknown','rejected')),
    attempt_id uuid UNIQUE, provider_id text, reason text,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
    accepted_at timestamptz
);
CREATE OR REPLACE FUNCTION study_receipt_delivery_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id text;
BEGIN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Receipt delivery intent is immutable' USING ERRCODE='23514'; END IF;
    IF TG_OP='UPDATE' AND (NEW.receipt_id IS DISTINCT FROM OLD.receipt_id
        OR NEW.student_id IS DISTINCT FROM OLD.student_id OR NEW.created_at IS DISTINCT FROM OLD.created_at) THEN
        RAISE EXCEPTION 'Receipt delivery identity is immutable' USING ERRCODE='23514';
    END IF;
    IF TG_OP='UPDATE' AND NOT (
        (OLD.state='pending' AND NEW.state='sending' AND OLD.attempt_id IS NULL AND NEW.attempt_id IS NOT NULL
            AND NEW.provider_id IS NULL AND NEW.accepted_at IS NULL)
        OR (OLD.state='sending' AND NEW.state IN ('held','accepted','unknown','rejected')
            AND NEW.attempt_id IS NOT DISTINCT FROM OLD.attempt_id
            AND ((NEW.state='accepted' AND NEW.provider_id ~ '^[0-9]{1,32}$' AND NEW.accepted_at IS NOT NULL)
                OR (NEW.state<>'accepted' AND NEW.provider_id IS NULL AND NEW.accepted_at IS NULL)))
    ) THEN RAISE EXCEPTION 'Receipt delivery state is immutable' USING ERRCODE='23514'; END IF;
    SELECT l.student_id INTO owner_id FROM study_receipts r
        JOIN study_ledger l ON l.id=r.payment_ledger_id WHERE r.id=NEW.receipt_id;
    IF owner_id IS DISTINCT FROM NEW.student_id THEN
        RAISE EXCEPTION 'Receipt delivery student mismatch' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS study_receipt_delivery_guard ON study_receipt_deliveries;
CREATE TRIGGER study_receipt_delivery_guard BEFORE INSERT OR UPDATE OR DELETE ON study_receipt_deliveries
    FOR EACH ROW EXECUTE FUNCTION study_receipt_delivery_guard();
CREATE TABLE IF NOT EXISTS study_cash_payroll_reviews (
    id uuid PRIMARY KEY, refund_entry_id bigint NOT NULL REFERENCES study_cash_operations(ledger_id) ON DELETE RESTRICT,
    original_payment_id bigint NOT NULL REFERENCES study_ledger(id) ON DELETE RESTRICT,
    group_id text NOT NULL, earning_month text NOT NULL CHECK(earning_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object'), detected_at timestamptz NOT NULL DEFAULT now(),
    state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','resolved')), revision bigint NOT NULL DEFAULT 1,
    resolution jsonb, UNIQUE(refund_entry_id,group_id,earning_month),
    CHECK((state='pending' AND resolution IS NULL) OR (state='resolved' AND jsonb_typeof(resolution)='object'))
);

CREATE OR REPLACE FUNCTION study_cash_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME='study_cash_intents' AND TG_OP='UPDATE' THEN
        IF OLD.result IS NULL AND NEW.result IS NOT NULL
           AND (to_jsonb(OLD)-'result')=(to_jsonb(NEW)-'result') THEN RETURN NEW; END IF;
    END IF;
    RAISE EXCEPTION 'Cash evidence is immutable' USING ERRCODE='23514';
END $$;
DROP TRIGGER IF EXISTS study_cash_intent_immutable ON study_cash_intents;
CREATE TRIGGER study_cash_intent_immutable BEFORE UPDATE OR DELETE ON study_cash_intents FOR EACH ROW EXECUTE FUNCTION study_cash_immutable();
DROP TRIGGER IF EXISTS study_cash_operation_immutable ON study_cash_operations;
CREATE TRIGGER study_cash_operation_immutable BEFORE UPDATE OR DELETE ON study_cash_operations FOR EACH ROW EXECUTE FUNCTION study_cash_immutable();
DROP TRIGGER IF EXISTS study_receipt_immutable ON study_receipts;
CREATE TRIGGER study_receipt_immutable BEFORE UPDATE OR DELETE ON study_receipts FOR EACH ROW EXECUTE FUNCTION study_cash_immutable();

CREATE OR REPLACE FUNCTION study_cash_ledger_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE protected boolean;
BEGIN
    SELECT EXISTS(SELECT 1 FROM study_cash_operations WHERE ledger_id=OLD.id)
        OR EXISTS(SELECT 1 FROM study_refund_requests WHERE original_payment_id=OLD.id) INTO protected;
    IF NOT protected THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cash journal is immutable' USING ERRCODE='23514'; END IF;
    IF (to_jsonb(OLD)-ARRAY['voided_at','voided_by','void_reason','notified_at'])
       IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['voided_at','voided_by','void_reason','notified_at']) THEN
        RAISE EXCEPTION 'Cash journal is immutable' USING ERRCODE='23514'; END IF;
    IF ROW(OLD.voided_at,OLD.voided_by,OLD.void_reason) IS DISTINCT FROM ROW(NEW.voided_at,NEW.voided_by,NEW.void_reason) THEN
        IF OLD.voided_at IS NOT NULL OR OLD.kind NOT IN ('payment','credit') OR NEW.voided_at IS NULL
           OR length(btrim(NEW.void_reason))=0 OR length(btrim(NEW.voided_by))=0
           OR EXISTS(SELECT 1 FROM study_refund_requests WHERE original_payment_id=OLD.id) THEN
            RAISE EXCEPTION 'Cash void is not allowed' USING ERRCODE='23514'; END IF;
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS study_cash_ledger_guard ON study_ledger;
CREATE TRIGGER study_cash_ledger_guard BEFORE UPDATE OR DELETE ON study_ledger FOR EACH ROW EXECUTE FUNCTION study_cash_ledger_guard();

CREATE OR REPLACE FUNCTION study_cash_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Refund evidence is immutable' USING ERRCODE='23514'; END IF;
    IF OLD.state<>'pending' OR NEW.state NOT IN ('approved','rejected') OR NEW.revision<>OLD.revision+1
       OR (to_jsonb(OLD)-ARRAY['state','revision','decided_by','decided_at','decision_reason'])
       IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['state','revision','decided_by','decided_at','decision_reason']) THEN
        RAISE EXCEPTION 'Refund evidence is immutable' USING ERRCODE='23514'; END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS study_cash_request_guard ON study_refund_requests;
CREATE TRIGGER study_cash_request_guard BEFORE UPDATE OR DELETE ON study_refund_requests FOR EACH ROW EXECUTE FUNCTION study_cash_request_guard();

CREATE OR REPLACE FUNCTION study_cash_check_entry(entry_id bigint, require_managed boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE e study_ledger%ROWTYPE; op study_cash_operations%ROWTYPE; p study_ledger%ROWTYPE;
    req study_refund_requests%ROWTYPE; managed boolean;
BEGIN
    SELECT * INTO e FROM study_ledger WHERE id=entry_id;
    IF NOT FOUND THEN RETURN; END IF;
    SELECT * INTO op FROM study_cash_operations WHERE ledger_id=entry_id;
    managed := FOUND;
    IF require_managed AND NOT managed THEN RAISE EXCEPTION 'Cash graph: operation missing' USING ERRCODE='23514'; END IF;
    IF managed THEN
        IF e.kind<>op.kind OR e.amount NOT BETWEEN 1 AND 100000000 OR e.period_index IS NOT NULL THEN
            RAISE EXCEPTION 'Cash graph: invalid journal kind or amount' USING ERRCODE='23514'; END IF;
        IF NOT EXISTS(SELECT 1 FROM students s JOIN study_group_members m ON m.student_id=s.id
            JOIN study_groups g ON g.id=m.group_id WHERE s.id=e.student_id AND m.id=e.member_id AND g.id=e.group_id) THEN
            RAISE EXCEPTION 'Cash graph: membership mismatch' USING ERRCODE='23514'; END IF;
        IF e.kind='payment' AND NOT EXISTS(SELECT 1 FROM study_receipts WHERE payment_ledger_id=e.id) THEN
            RAISE EXCEPTION 'Cash graph: receipt missing' USING ERRCODE='23514'; END IF;
        IF e.kind='refund' THEN
            SELECT * INTO p FROM study_ledger WHERE id=op.original_payment_id FOR UPDATE;
            SELECT * INTO req FROM study_refund_requests WHERE id=op.refund_request_id;
            IF req.state IS DISTINCT FROM 'approved' OR p.kind IS DISTINCT FROM 'payment' OR p.voided_at IS NOT NULL
               OR e.voided_at IS NOT NULL OR p.amount<=0 OR req.original_payment_id<>p.id
               OR ROW(e.student_id,e.group_id,e.member_id,e.amount)
               IS DISTINCT FROM ROW(req.student_id,req.group_id,req.member_id,req.amount)
               OR ROW(e.student_id,e.group_id,e.member_id) IS DISTINCT FROM ROW(p.student_id,p.group_id,p.member_id) THEN
                RAISE EXCEPTION 'Cash graph: refund lineage mismatch' USING ERRCODE='23514'; END IF;
            IF NOT EXISTS(SELECT 1 FROM study_cash_payroll_reviews r WHERE r.refund_entry_id=e.id
                AND r.original_payment_id=p.id AND r.group_id=p.group_id AND r.earning_month=to_char(p.date,'YYYY-MM')) THEN
                RAISE EXCEPTION 'Cash graph: payroll review missing' USING ERRCODE='23514'; END IF;
        END IF;
    END IF;
    IF EXISTS(SELECT 1 FROM study_refund_requests WHERE original_payment_id=e.id) THEN
        PERFORM 1 FROM study_ledger WHERE id=e.id FOR UPDATE;
        IF e.kind<>'payment' OR e.amount<=0 OR e.voided_at IS NOT NULL
           OR EXISTS(SELECT 1 FROM study_refund_requests r WHERE r.original_payment_id=e.id AND
                ROW(r.student_id,r.group_id,r.member_id) IS DISTINCT FROM ROW(e.student_id,e.group_id,e.member_id))
           OR (SELECT COALESCE(sum(amount),0) FROM study_refund_requests WHERE original_payment_id=e.id AND state='approved')>e.amount THEN
            RAISE EXCEPTION 'Cash graph: original payment or refund cap invalid' USING ERRCODE='23514'; END IF;
        FOR req IN SELECT * FROM study_refund_requests WHERE original_payment_id=e.id LOOP
            IF (req.state='approved') IS DISTINCT FROM EXISTS(SELECT 1 FROM study_cash_operations o
                JOIN study_ledger l ON l.id=o.ledger_id WHERE o.refund_request_id=req.id AND o.original_payment_id=e.id
                AND o.kind='refund' AND l.kind='refund' AND l.amount=req.amount AND l.voided_at IS NULL
                AND ROW(l.student_id,l.group_id,l.member_id)=ROW(req.student_id,req.group_id,req.member_id)) THEN
                RAISE EXCEPTION 'Cash graph: approved request requires one refund' USING ERRCODE='23514'; END IF;
        END LOOP;
    END IF;
END $$;

CREATE OR REPLACE FUNCTION study_cash_graph_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n bigint; active boolean;
BEGIN
    IF TG_TABLE_NAME='study_cash_intents' THEN
        IF EXISTS(SELECT 1 FROM study_cash_intents WHERE actor_id=NEW.actor_id AND intent_key=NEW.intent_key AND result IS NULL) THEN
            RAISE EXCEPTION 'Cash graph: incomplete intent' USING ERRCODE='23514'; END IF;
        RETURN NULL;
    ELSIF TG_TABLE_NAME='study_ledger' THEN
        SELECT COALESCE((SELECT data->>'enabled'='true' FROM json_data WHERE key='task9Cash'),false) INTO active;
        PERFORM study_cash_check_entry(NEW.id, NEW.kind IN ('debit','refund') OR (TG_OP='INSERT' AND active AND NEW.kind='payment'));
    ELSIF TG_TABLE_NAME='study_cash_operations' THEN
        PERFORM study_cash_check_entry(NEW.ledger_id,true);
        IF NEW.original_payment_id IS NOT NULL THEN PERFORM study_cash_check_entry(NEW.original_payment_id); END IF;
    ELSIF TG_TABLE_NAME='study_refund_requests' THEN
        PERFORM study_cash_check_entry(NEW.original_payment_id);
    ELSIF TG_TABLE_NAME='study_receipts' THEN
        IF NOT EXISTS(SELECT 1 FROM study_cash_operations WHERE ledger_id=NEW.payment_ledger_id AND kind='payment') THEN
            RAISE EXCEPTION 'Cash graph: receipt requires managed payment' USING ERRCODE='23514'; END IF;
        PERFORM study_cash_check_entry(NEW.payment_ledger_id,true);
    ELSIF TG_TABLE_NAME='study_cash_payroll_reviews' THEN
        SELECT original_payment_id INTO n FROM study_cash_operations WHERE ledger_id=NEW.refund_entry_id AND kind='refund';
        IF n IS DISTINCT FROM NEW.original_payment_id THEN RAISE EXCEPTION 'Cash graph: review lineage mismatch' USING ERRCODE='23514'; END IF;
        PERFORM study_cash_check_entry(NEW.refund_entry_id,true);
    END IF;
    RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS study_cash_graph_ledger ON study_ledger;
CREATE CONSTRAINT TRIGGER study_cash_graph_ledger AFTER INSERT OR UPDATE ON study_ledger DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION study_cash_graph_trigger();
DROP TRIGGER IF EXISTS study_cash_graph_operation ON study_cash_operations;
CREATE CONSTRAINT TRIGGER study_cash_graph_operation AFTER INSERT ON study_cash_operations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION study_cash_graph_trigger();
DROP TRIGGER IF EXISTS study_cash_graph_request ON study_refund_requests;
CREATE CONSTRAINT TRIGGER study_cash_graph_request AFTER INSERT OR UPDATE ON study_refund_requests DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION study_cash_graph_trigger();
DROP TRIGGER IF EXISTS study_cash_graph_receipt ON study_receipts;
CREATE CONSTRAINT TRIGGER study_cash_graph_receipt AFTER INSERT ON study_receipts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION study_cash_graph_trigger();
DROP TRIGGER IF EXISTS study_cash_graph_intent ON study_cash_intents;
CREATE CONSTRAINT TRIGGER study_cash_graph_intent AFTER INSERT OR UPDATE ON study_cash_intents DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION study_cash_graph_trigger();
DROP TRIGGER IF EXISTS study_cash_graph_review ON study_cash_payroll_reviews;
CREATE CONSTRAINT TRIGGER study_cash_graph_review AFTER INSERT OR UPDATE ON study_cash_payroll_reviews DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION study_cash_graph_trigger();
COMMIT;
`;
