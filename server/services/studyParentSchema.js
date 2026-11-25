'use strict';
// Additive schema: no student row rewrite. Trigger catches every future parent
// phone write, including imports and raw SQL, not only this feature's endpoints.
module.exports = String.raw`
CREATE TABLE IF NOT EXISTS study_parent_revisions (
    student_id TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
    revision BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS study_parent_invites (
    id UUID PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    phone_hash TEXT NOT NULL,
    revision BIGINT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    consumed_at TIMESTAMPTZ,
    attempts JSONB NOT NULL DEFAULT '{}',
    total_attempts INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS study_parent_one_pending ON study_parent_invites(student_id)
    WHERE revoked_at IS NULL AND consumed_at IS NULL;
CREATE TABLE IF NOT EXISTS study_parent_sessions (
    telegram_id BIGINT PRIMARY KEY,
    chat_id BIGINT NOT NULL,
    flow TEXT NOT NULL CHECK(flow IN ('parent','crm','none')),
    invite_id UUID REFERENCES study_parent_invites(id) ON DELETE SET NULL,
    version UUID NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    starts INTEGER NOT NULL DEFAULT 1,
    last_start TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS study_parent_links (
    id UUID PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    telegram_id BIGINT NOT NULL,
    chat_id BIGINT NOT NULL,
    phone_hash TEXT NOT NULL,
    revision BIGINT NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ,
    created_by TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS study_parent_one_active ON study_parent_links(student_id) WHERE active;
CREATE INDEX IF NOT EXISTS study_parent_telegram ON study_parent_links(telegram_id) WHERE active;
CREATE TABLE IF NOT EXISTS study_parent_audit (
    id BIGSERIAL PRIMARY KEY,
    student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    actor TEXT NOT NULL,
    data JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION study_parent_phone(value TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN digits ~ '^[0-9]{9}$' THEN '998'||digits
                WHEN digits ~ '^998[0-9]{9}$' THEN digits ELSE '' END
    FROM (SELECT regexp_replace(COALESCE(value,''),'[^0-9]','','g') AS digits) p
$$;
CREATE OR REPLACE FUNCTION study_parent_revoke(target TEXT) RETURNS BIGINT
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE next_revision BIGINT;
BEGIN
    INSERT INTO study_parent_revisions(student_id,revision) VALUES(target,1)
    ON CONFLICT(student_id) DO UPDATE SET revision=study_parent_revisions.revision+1
    RETURNING revision INTO next_revision;
    UPDATE study_parent_invites SET revoked_at=now() WHERE student_id=target AND revoked_at IS NULL AND consumed_at IS NULL;
    UPDATE study_parent_links SET active=false,revoked_at=now() WHERE student_id=target AND active;
    UPDATE study_parent_sessions SET flow='parent',expires_at=now()
    WHERE invite_id IN (SELECT id FROM study_parent_invites WHERE student_id=target);
    RETURN next_revision;
END $$;
CREATE OR REPLACE FUNCTION study_parent_phone_changed() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
    IF study_parent_phone(OLD.extra_data->>'parentPhone') IS DISTINCT FROM study_parent_phone(NEW.extra_data->>'parentPhone') THEN
        PERFORM study_parent_revoke(NEW.id);
    END IF;
    RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER study_parent_phone_update AFTER UPDATE OF extra_data ON students
FOR EACH ROW EXECUTE FUNCTION study_parent_phone_changed();
`;
