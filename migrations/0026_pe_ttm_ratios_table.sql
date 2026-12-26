-- ── P/E (TTM) admin snapshot ─────────────────────────────────────
-- v_latest_pe_ttm already computes the ratio, but @adminjs/sql only
-- discovers BASE TABLE resources: its postgres parser filters
-- information_schema.tables on table_type = 'BASE TABLE'. Binding a view
-- throws `Table does not exist` and aborts the whole AdminJS build, so
-- /admin goes down entirely rather than just that one resource.
--
-- This table is therefore a materialised copy of the view, refreshed by
-- recomputePeTtm() on ingest. It is created AS SELECT ... WITH NO DATA so
-- the column types come from the view itself and cannot drift.
--
-- No FK to stocks: the view LEFT JOINs it deliberately, so a symbol whose
-- share count is missing still yields a usable P/E. A FK would reject those
-- rows and silently drop real data.
CREATE TABLE IF NOT EXISTS pe_ttm_ratios AS
SELECT * FROM v_latest_pe_ttm WITH NO DATA;

ALTER TABLE pe_ttm_ratios
    ADD COLUMN IF NOT EXISTS computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- One row per symbol, newest snapshot.
ALTER TABLE pe_ttm_ratios
    DROP CONSTRAINT IF EXISTS pe_ttm_ratios_pkey;
ALTER TABLE pe_ttm_ratios
    ADD CONSTRAINT pe_ttm_ratios_pkey PRIMARY KEY (symbol);

CREATE INDEX IF NOT EXISTS idx_pe_ttm_ratios_pe ON pe_ttm_ratios (pe_ttm);

COMMENT ON TABLE pe_ttm_ratios IS
    'Refreshable copy of v_latest_pe_ttm. Exists because @adminjs/sql cannot bind views.';

-- Seed from the view so the panel has data before the next ingest run.
INSERT INTO pe_ttm_ratios (
    symbol, name, sector, earnings_period_end, duration_months,
    ttm_net_profit_million_rial, ttm_revenue_million_rial, mcap_rial,
    mcap_date, shares_outstanding, ttm_net_profit_rial, eps_ttm_rials,
    is_profitable, pe_ttm, computed_at
)
SELECT
    symbol, name, sector, earnings_period_end, duration_months,
    ttm_net_profit_million_rial, ttm_revenue_million_rial, mcap_rial,
    mcap_date, shares_outstanding, ttm_net_profit_rial, eps_ttm_rials,
    is_profitable, pe_ttm, NOW()
FROM v_latest_pe_ttm
ON CONFLICT (symbol) DO UPDATE SET
    name = EXCLUDED.name,
    sector = EXCLUDED.sector,
    earnings_period_end = EXCLUDED.earnings_period_end,
    duration_months = EXCLUDED.duration_months,
    ttm_net_profit_million_rial = EXCLUDED.ttm_net_profit_million_rial,
    ttm_revenue_million_rial = EXCLUDED.ttm_revenue_million_rial,
    mcap_rial = EXCLUDED.mcap_rial,
    mcap_date = EXCLUDED.mcap_date,
    shares_outstanding = EXCLUDED.shares_outstanding,
    ttm_net_profit_rial = EXCLUDED.ttm_net_profit_rial,
    eps_ttm_rials = EXCLUDED.eps_ttm_rials,
    is_profitable = EXCLUDED.is_profitable,
    pe_ttm = EXCLUDED.pe_ttm,
    computed_at = NOW();
