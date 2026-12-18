-- ── P/B read view ────────────────────────────────────────────────
-- Exposes price-to-book for every symbol with a verified balance sheet.
--
-- Units: balance_sheets.equity_million_rial is in MILLIONS of Rial
-- (Codal's native unit), while market_cap_history.mcap_rial is in Rial.
-- P/B is dimensionless, so the conversion must happen exactly once here:
--     pb = mcap_rial / (equity_million_rial * 1e6)
--
-- Latest-per-symbol semantics: both inputs are point-in-time series, so the
-- view takes the newest row from each. `equity_period_end` is exposed so
-- consumers can see how stale the book value is relative to the price.
--
-- capital_verified is required: an unverified row may be a subsidiary's
-- statement, which would make the ratio meaningless.
CREATE OR REPLACE VIEW v_latest_pb AS
WITH latest_book AS (
    SELECT DISTINCT ON (symbol)
           symbol,
           period_end,
           equity_million_rial,
           total_assets_million_rial,
           fetched_at
    FROM balance_sheets
    WHERE capital_verified
      AND equity_million_rial IS NOT NULL
      AND equity_million_rial > 0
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
    b.symbol,
    b.period_end                                   AS equity_period_end,
    b.equity_million_rial,
    m.mcap_rial,
    m.mcap_date,
    (b.equity_million_rial * 1e6)                  AS equity_rial,
    (m.mcap_rial / (b.equity_million_rial * 1e6))::numeric(20,4) AS pb
FROM latest_book b
JOIN latest_mcap m ON m.symbol = b.symbol;

COMMENT ON VIEW v_latest_pb IS
    'Price-to-book per symbol: mcap_rial / (equity_million_rial * 1e6). Requires a capital-verified balance sheet.';
