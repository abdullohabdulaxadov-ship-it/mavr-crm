'use strict';

// Additive only. Existing group payroll and staff penalties remain canonical
// for their respective facts; a salary approval freezes references to them.
module.exports = String.raw`
CREATE TABLE IF NOT EXISTS salary_settings (
    id BIGSERIAL PRIMARY KEY,
    owner_kind TEXT NOT NULL CHECK (owner_kind IN ('role','employee')),
    owner_id TEXT NOT NULL,
    effective_from DATE NOT NULL,
    rules JSONB NOT NULL,
    revision UUID NOT NULL,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(owner_kind,owner_id,effective_from)
);
CREATE INDEX IF NOT EXISTS salary_settings_lookup
    ON salary_settings(owner_kind,owner_id,effective_from DESC);
CREATE TABLE IF NOT EXISTS salary_adjustments (
    id UUID PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES hr_employees(id),
    effective_date DATE NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('bonus','advance','penalty-reversal')),
    amount BIGINT NOT NULL CHECK (amount > 0 AND amount <= 1000000000),
    reason TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    voided_at TIMESTAMPTZ,
    voided_by TEXT NOT NULL DEFAULT '',
    void_reason TEXT NOT NULL DEFAULT ''
);
ALTER TABLE salary_adjustments ADD COLUMN IF NOT EXISTS source_penalty_id BIGINT;
CREATE UNIQUE INDEX IF NOT EXISTS salary_adjustments_penalty_source
    ON salary_adjustments(source_penalty_id) WHERE source_penalty_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS salary_adjustments_employee
    ON salary_adjustments(employee_id,effective_date) WHERE voided_at IS NULL;
CREATE TABLE IF NOT EXISTS salary_refund_resolutions (
    id UUID PRIMARY KEY,
    refund_id BIGINT NOT NULL REFERENCES study_ledger(id),
    revision INTEGER NOT NULL CHECK (revision > 0),
    allocations JSONB NOT NULL,
    reason TEXT NOT NULL,
    approved_by TEXT NOT NULL,
    approved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(refund_id,revision)
);
CREATE INDEX IF NOT EXISTS salary_refund_resolutions_latest
    ON salary_refund_resolutions(refund_id,revision DESC);
CREATE TABLE IF NOT EXISTS payrolls (
    id UUID PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES hr_employees(id),
    date_start DATE NOT NULL,
    date_end DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('approved','paid')),
    basis_hash TEXT NOT NULL CHECK (basis_hash ~ '^[a-f0-9]{64}$'),
    settings_id BIGINT REFERENCES salary_settings(id),
    fixed_amount BIGINT NOT NULL,
    new_kpi_amount BIGINT NOT NULL,
    old_kpi_amount BIGINT NOT NULL,
    teacher_amount BIGINT NOT NULL,
    bonus_amount BIGINT NOT NULL,
    penalty_amount BIGINT NOT NULL,
    penalty_reversal_amount BIGINT NOT NULL DEFAULT 0,
    advance_amount BIGINT NOT NULL,
    total_amount BIGINT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    approved_by TEXT NOT NULL,
    approved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_by TEXT,
    paid_at TIMESTAMPTZ,
    paid_date DATE,
    paid_method TEXT CHECK (paid_method IN ('cash','bank')),
    paid_reference TEXT,
    CHECK (date_start <= date_end),
    UNIQUE(employee_id,date_start,date_end)
);
ALTER TABLE payrolls ADD COLUMN IF NOT EXISTS penalty_reversal_amount BIGINT NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS payrolls_employee_period ON payrolls(employee_id,date_start,date_end);
CREATE TABLE IF NOT EXISTS payroll_items (
    id BIGSERIAL PRIMARY KEY,
    payroll_id UUID NOT NULL REFERENCES payrolls(id) ON DELETE RESTRICT,
    source_key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('fixed','new-kpi','old-kpi','teacher','bonus','penalty','penalty-reversal','advance')),
    amount BIGINT NOT NULL,
    student_id TEXT,
    group_id TEXT,
    payment_id BIGINT,
    source_date DATE NOT NULL,
    detail JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE(payroll_id,source_key)
);
CREATE INDEX IF NOT EXISTS payroll_items_payment ON payroll_items(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payroll_items_student ON payroll_items(student_id) WHERE student_id IS NOT NULL;
`;
