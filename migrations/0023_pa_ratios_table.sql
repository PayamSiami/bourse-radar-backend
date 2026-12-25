-- ── P/A admin snapshot ───────────────────────────────────────────
-- v_latest_pa already computes the ratio, but @adminjs/sql only discovers
-- BASE TABLE resources: its postgres parser filters
-- information_schema.tables on table_type = 'BASE TABLE'. Binding a view
-- throws `Table does not exist` and aborts the whole AdminJS build, so
-- /admin goes down entirely rather than just that one resource.
--
-- This table is therefore a materialised copy of the view, refreshed by
-- recomputePa()/recomputePs() on ingest. It is created AS SELECT ... WITH
-- NO DATA so the column types come from the view itself and cannot drift.
--
-- No FK to stocks: the view LEFT JOINs it deliberately, so a symbol with
-- no stocks row still has a usable ratio. A FK would reject those rows
-- and silently drop real data.
CREATE TABLE IF NOT EXISTS pa_ratios AS
SELECT * FROM v_latest_pa WITH NO DATA;

ALTER TABLE pa_ratios
    ADD COLUMN IF NOT EXISTS computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- One row per symbol, newest snapshot.
ALTER TABLE pa_ratios
    DROP CONSTRAINT IF EXISTS pa_ratios_pkey;
ALTER TABLE pa_ratios
    ADD CONSTRAINT pa_ratios_pkey PRIMARY KEY (symbol);

CREATE INDEX IF NOT EXISTS idx_pa_ratios_pa ON pa_ratios (pa);
CREATE INDEX IF NOT EXISTS idx_pa_ratios_asset_class ON pa_ratios (asset_class);

COMMENT ON TABLE pa_ratios IS
    'Refreshable copy of v_latest_pa. Exists because @adminjs/sql cannot bind views.';

-- Seed from the view so the panel has data before the next ingest run.
INSERT INTO pa_ratios (
    symbol, name, sector, assets_period_end, total_assets_million_rial,
    equity_million_rial, mcap_rial, mcap_date, total_assets_rial, pa,
    equity_to_assets, asset_class, computed_at
)
SELECT
    symbol, name, sector, assets_period_end, total_assets_million_rial,
    equity_million_rial, mcap_rial, mcap_date, total_assets_rial, pa,
    equity_to_assets, asset_class, NOW()
FROM v_latest_pa
ON CONFLICT (symbol) DO UPDATE SET
    name = EXCLUDED.name,
    sector = EXCLUDED.sector,
    assets_period_end = EXCLUDED.assets_period_end,
    total_assets_million_rial = EXCLUDED.total_assets_million_rial,
    equity_million_rial = EXCLUDED.equity_million_rial,
    mcap_rial = EXCLUDED.mcap_rial,
    mcap_date = EXCLUDED.mcap_date,
    total_assets_rial = EXCLUDED.total_assets_rial,
    pa = EXCLUDED.pa,
    equity_to_assets = EXCLUDED.equity_to_assets,
    asset_class = EXCLUDED.asset_class,
    computed_at = NOW();
