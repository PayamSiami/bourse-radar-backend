-- ── P/S materialised table ───────────────────────────────────────
-- Why this exists: @adminjs/sql discovers resources with
--     SELECT ... FROM information_schema.tables WHERE table_type='BASE TABLE'
-- (node_modules/@adminjs/sql/lib/dialects/postgres.parser.js). A plain VIEW
-- is therefore invisible to the adapter, and db.table('v_latest_ps') throws
-- "Table does not exist" — which aborts AdminJS construction entirely and
-- takes the whole /admin panel down, not just this resource.
--
-- So the verified v_latest_ps view stays the single source of the formula,
-- and this table is a refreshable copy of it that AdminJS can bind to.
-- recomputePs() in services/ingest.ts truncates and repopulates this table.
--
-- CREATE TABLE AS ... WITH NO DATA copies the view's column types exactly,
-- which keeps the INSERT ... SELECT in recomputePs() type-safe by
-- construction: the two cannot drift.
CREATE TABLE IF NOT EXISTS ps_ratios AS
    SELECT * FROM v_latest_ps WITH NO DATA;

ALTER TABLE ps_ratios ADD COLUMN IF NOT EXISTS computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ps_ratios_pkey'
    ) THEN
        ALTER TABLE ps_ratios ADD PRIMARY KEY (symbol);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ps_ratios_ps ON ps_ratios (ps);

COMMENT ON TABLE ps_ratios IS
    'Refreshable copy of v_latest_ps so AdminJS can bind it (the adapter cannot see views). Refresh via recomputePs().';

-- Seed immediately so the AdminJS resource is never empty on first boot.
INSERT INTO ps_ratios (
    symbol, month_end, period_end_date, ytd_months_covered,
    ytd_total_rial, ytd_total_usd, mcap_rial, mcap_date,
    ytd_revenue_rial, ps, ps_annualized
)
SELECT
    symbol, month_end, period_end_date, ytd_months_covered,
    ytd_total_rial, ytd_total_usd, mcap_rial, mcap_date,
    ytd_revenue_rial, ps, ps_annualized
FROM v_latest_ps
ON CONFLICT (symbol) DO UPDATE SET
    month_end          = EXCLUDED.month_end,
    period_end_date    = EXCLUDED.period_end_date,
    ytd_months_covered = EXCLUDED.ytd_months_covered,
    ytd_total_rial     = EXCLUDED.ytd_total_rial,
    ytd_total_usd      = EXCLUDED.ytd_total_usd,
    mcap_rial          = EXCLUDED.mcap_rial,
    mcap_date          = EXCLUDED.mcap_date,
    ytd_revenue_rial   = EXCLUDED.ytd_revenue_rial,
    ps                 = EXCLUDED.ps,
    ps_annualized      = EXCLUDED.ps_annualized,
    computed_at        = NOW();
