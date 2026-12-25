-- ── P/A read view ────────────────────────────────────────────────
-- Price-to-assets: how much the market pays per Rial of total assets.
--
-- Units: balance_sheets.total_assets_million_rial is in MILLIONS of Rial
-- (Codal's native unit), exactly like equity_million_rial, while
-- market_cap_history.mcap_rial is in Rial. P/A is dimensionless, so the
-- conversion happens exactly once here:
--     pa = mcap_rial / (total_assets_million_rial * 1e6)
--
-- Same latest-per-symbol semantics as v_latest_pb: both inputs are
-- point-in-time series, so the newest row of each is taken.
--
-- capital_verified is required for the same reason as P/B — an unverified
-- row may be a subsidiary's statement, which would make the ratio
-- meaningless. Assets are additionally required to be positive: a
-- non-positive denominator is not a small ratio, it is nonsense.
--
-- ── asset_class ──────────────────────────────────────────────────
-- Banks and insurers hold assets an order of magnitude larger than their
-- equity, so their P/A lands near 0.03-0.15 while manufacturers run 5-9.
-- Putting both in one percentile distribution makes the aggregate
-- misleading. Rather than silently dropping the financials (which would
-- hide rows and leave consumers wondering where the banks went), every
-- symbol is kept and tagged so callers can segment explicitly.
--
-- Order matters: a symbol flagged as more than one of these is reported
-- under the first match, with bank taking precedence since it is the most
-- extreme distorting case.
--
-- 'unknown' is returned when a symbol has a balance sheet but no matching
-- stocks row — flagged rather than defaulted to 'non_financial', which
-- would be a silent misclassification.
CREATE OR REPLACE VIEW v_latest_pa AS
WITH latest_assets AS (
    SELECT DISTINCT ON (symbol)
           symbol,
           period_end,
           total_assets_million_rial,
           equity_million_rial,
           fetched_at
    FROM balance_sheets
    WHERE capital_verified
      AND total_assets_million_rial IS NOT NULL
      AND total_assets_million_rial > 0
    ORDER BY symbol, period_end DESC
),
latest_mcap AS (
    SELECT DISTINCT ON (symbol)
           symbol,
           mcap_rial,
           date AS mcap_date
    FROM market_cap_history
    WHERE mcap_rial IS NOT NULL
      AND mcap_rial > 0
    ORDER BY symbol, date DESC
)
SELECT
    a.symbol,
    s.name,
    s.sector,
    a.period_end                                          AS assets_period_end,
    a.total_assets_million_rial,
    a.equity_million_rial,
    m.mcap_rial,
    m.mcap_date,
    (a.total_assets_million_rial * 1e6)                   AS total_assets_rial,
    (m.mcap_rial / (a.total_assets_million_rial * 1e6))::numeric(20,4) AS pa,
    -- Equity/assets ratio, exposed because it is what makes financials
    -- incomparable with the rest: a low value here explains a low P/A
    -- without requiring the caller to fetch a second table.
    (a.equity_million_rial / NULLIF(a.total_assets_million_rial, 0))::numeric(12,6) AS equity_to_assets,
    CASE
        WHEN s.symbol IS NULL          THEN 'unknown'
        WHEN s.is_bank                 THEN 'bank'
        WHEN s.is_insurance            THEN 'insurance'
        WHEN s.is_holding_company      THEN 'holding'
        ELSE 'non_financial'
    END                                                   AS asset_class
FROM latest_assets a
JOIN latest_mcap m      ON m.symbol = a.symbol
LEFT JOIN stocks s      ON s.symbol = a.symbol;

COMMENT ON VIEW v_latest_pa IS
    'Price-to-assets per symbol: mcap_rial / (total_assets_million_rial * 1e6). Requires a capital-verified balance sheet. asset_class separates banks/insurers, whose P/A is structurally far lower.';
