'use strict';

module.exports = String.raw`
CREATE TABLE IF NOT EXISTS study_bulk_message_drafts (
    request_key TEXT PRIMARY KEY CHECK (request_key ~ '^[a-f0-9]{32}$'),
    actor_id TEXT NOT NULL,
    channel TEXT NOT NULL CHECK (channel IN ('sms','telegram')),
    audience TEXT NOT NULL CHECK (audience IN ('student','parent')),
    body TEXT NOT NULL,
    student_ids TEXT[] NOT NULL,
    signature TEXT NOT NULL,
    result JSONB NOT NULL,
    state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','approved','cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    approved_by TEXT,
    approved_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS study_bulk_message_deliveries (
    id BIGSERIAL PRIMARY KEY,
    request_key TEXT NOT NULL REFERENCES study_bulk_message_drafts(request_key),
    recipient_hash TEXT NOT NULL CHECK (recipient_hash ~ '^[a-f0-9]{64}$'),
    student_ids TEXT[] NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('pending','sending','accepted','held','rejected','unknown')),
    reason TEXT,
    attempt_id UUID,
    provider_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(request_key,recipient_hash)
);
CREATE INDEX IF NOT EXISTS study_bulk_message_pending ON study_bulk_message_deliveries(state,created_at,id)
    WHERE state='pending';
`;
