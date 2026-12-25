-- ── P/S read view ────────────────────────────────────────────────
-- Exposes price-to-sales for every symbol with both a reported sales
-- figure and a market cap.
--
-- UNITS (verified against the stored FX rate, not assumed):
--   monthly_sales.ytd_total_rial is in MILLIONS of Rial — Codal's native
--   unit. Proof: fx_rate_rial (2,943,430) is reproduced exactly by
--   (ytd_total_rial * 1e6) / ytd_total_usd, whereas treating the column as
--   raw Rial yields an implied rate of ~3, which is not a real exchange
--   rate. market_cap_history.mcap_rial is in Rial. So the conversion must
--   happen exactly once, here:
--       ps = mcap_rial / (ytd_total_rial * 1e6)
--
-- WINDOW — read this before trusting the number:
--   monthly_sales currently holds a single month per symbol, so a true
--   trailing-twelve-month P/S cannot be computed. This view uses
--   YEAR-TO-DATE revenue exactly as the issuer reported it, and exposes
--   `ytd_months_covered` so consumers can see how much of a year the
--   figure actually spans. P/S on a partial year is NOT comparable to
--   P/S on a full year: for a company 6 months into its fiscal year the
--   ratio is roughly double its annualised equivalent. Compare symbols
--   only at a similar `ytd_months_covered`.
--
-- Why a view rather than a snapshot table: forward_pe is append-only, so
-- every recomputation adds another row and consumers must filter for the
-- newest. A view always reflects current inputs and cannot go stale.
CREATE OR REPLACE VIEW v_latest_ps AS
WITH latest_sales AS (
    SELECT DISTINCT ON (symbol)
           symbol,
           month_end,
           period_end_date,
           sales_amount_million_rial,
           ytd_total_rial,
           ytd_total_usd,
           -- Months of the fiscal year covered by the YTD figure. Reported
           -- monthlies are noisy, so this is an estimate derived from the
           -- YTD/monthly ratio, clamped to a sane 1..12 range.
           LEAST(
               12,
               GREATEST(
                   1,
                   ROUND(
                       ytd_total_rial / NULLIF(sales_amount_million_rial, 0)
                   )::int
               )
           ) AS ytd_months_covered,
           fetched_at
    FROM monthly_sales
    WHERE ytd_total_rial IS NOT NULL
      AND ytd_total_rial > 0
    ORDER BY symbol, month_end DESC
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
    s.symbol,
    s.month_end,
    s.period_end_date,
    s.ytd_months_covered,
    s.ytd_total_rial,
    s.ytd_total_usd,
    m.mcap_rial,
    m.mcap_date,
    (s.ytd_total_rial * 1e6)                                  AS ytd_revenue_rial,
    (m.mcap_rial / (s.ytd_total_rial * 1e6))::numeric(20,4)   AS ps,
    -- Annualised view: scales the YTD figure to a full year. Useful for
    -- cross-symbol comparison, but it is an extrapolation, not a report.
    (m.mcap_rial / ((s.ytd_total_rial * 1e6) * 12.0
        / NULLIF(s.ytd_months_covered, 0)))::numeric(20,4)    AS ps_annualized
FROM latest_sales s
JOIN latest_mcap m ON m.symbol = s.symbol;

COMMENT ON VIEW v_latest_ps IS
    'Price-to-sales per symbol: mcap_rial / (ytd_total_rial * 1e6). Uses YEAR-TO-DATE revenue (a full TTM window is unavailable); check ytd_months_covered before comparing symbols.';
