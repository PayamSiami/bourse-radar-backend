-- ── P/E (TTM) read view ─────────────────────────────────────────
-- Price-to-earnings on trailing-twelve-month net profit.
--
-- Units: ttm_earnings.ttm_net_profit_million_rial is in MILLIONS of Rial
-- (Codal's native unit) while market_cap_history.mcap_rial is in Rial.
-- P/E is dimensionless, so the conversion happens exactly once here:
--     pe_ttm = mcap_rial / (ttm_net_profit_million_rial * 1e6)
--
-- ── why a loss yields NULL, not a negative P/E ──────────────────
-- A negative P/E is not "very cheap"; it is meaningless — the denominator
-- has changed sign, so the ordering inverts and a loss-making company would
-- rank as the cheapest in any sort. The row is therefore kept (so the company
-- does not silently vanish) with pe_ttm NULL and is_profitable false, letting
-- callers decide how to treat it.
--
-- Same latest-per-symbol semantics as the other ratio views: both inputs are
-- point-in-time series, so the newest row of each is taken.
CREATE OR REPLACE VIEW v_latest_pe_ttm AS
WITH latest_earnings AS (
    SELECT DISTINCT ON (symbol)
           symbol,
           period_end,
           duration_months,
           ttm_net_profit_million_rial,
           ttm_revenue_million_rial,
           capital_million_rial,
           method,
           fetched_at
    FROM ttm_earnings
    WHERE ttm_net_profit_million_rial IS NOT NULL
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
    e.symbol,
    s.name,
    s.sector,
    e.period_end                                       AS earnings_period_end,
    e.duration_months,
    e.ttm_net_profit_million_rial,
    e.ttm_revenue_million_rial,
    m.mcap_rial,
    m.mcap_date,
    st.shares_outstanding,
    (e.ttm_net_profit_million_rial * 1e6)              AS ttm_net_profit_rial,
    -- EPS over the same twelve months, Rial per share. NULL when the share
    -- count is unknown rather than assuming one.
    ((e.ttm_net_profit_million_rial * 1e6)
        / NULLIF(st.shares_outstanding, 0))::numeric(20, 4) AS eps_ttm_rials,
    (e.ttm_net_profit_million_rial > 0)                AS is_profitable,
    CASE
        WHEN e.ttm_net_profit_million_rial > 0
        THEN (m.mcap_rial
              / (e.ttm_net_profit_million_rial * 1e6))::numeric(20, 4)
        ELSE NULL
    END                                                AS pe_ttm
FROM latest_earnings e
JOIN latest_mcap m       ON m.symbol = e.symbol
LEFT JOIN stocks st      ON st.symbol = e.symbol
LEFT JOIN stocks s       ON s.symbol = e.symbol;

COMMENT ON VIEW v_latest_pe_ttm IS
    'Price-to-earnings (TTM) per symbol: mcap_rial / (ttm_net_profit_million_rial * 1e6). pe_ttm is NULL for loss-makers so they cannot rank as cheapest; is_profitable carries that information instead.';
