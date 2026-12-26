-- ── TTM earnings (trailing twelve months) ───────────────────────
-- Codal's interim income statement prints several CUMULATIVE year-to-date
-- columns side by side: this year's YTD, last year's same YTD, and the last
-- full year. That is exactly the arithmetic trailing-twelve-month needs:
--
--     TTM = prior_full_year + current_YTD − prior_year_same_YTD
--
-- so ONE letter is sufficient; no four-filing accumulation is required.
--
-- Units: Codal reports in MILLIONS of Rial, so both earnings figures are
-- stored in that unit and converted exactly once, in the view.
--
-- ── why capital_million_rial is stored ──────────────────────────
-- Codal lists SUBSIDIARY companies' filings under the parent's symbol when
-- the search is made with Childs=true. Those statements parse perfectly but
-- belong to a different legal entity — فولاد's subsidiary filings report a
-- capital of 10,000 M Rial against the issuer's 1,935,000,000. Building P/E
-- from them produced values of 125 and 4,684: plausible-looking and
-- completely wrong.
--
-- The printed registered capital is the fingerprint that identifies the
-- issuer: it equals shares_outstanding / 1000. It is stored here so the
-- provenance of every row is auditable, and the ingest only writes rows
-- whose capital matches — an absent ratio is recoverable, a wrong one
-- silently corrupts every valuation downstream.
CREATE TABLE IF NOT EXISTS ttm_earnings (
    symbol                     TEXT PRIMARY KEY,
    -- Jalali period end of the YTD column the figure was anchored on.
    period_end                 TEXT NOT NULL,
    -- Months that YTD column covered (12 when a full year needed no arithmetic).
    duration_months            INTEGER NOT NULL,
    -- Trailing-twelve-month figures, MILLIONS of Rial.
    ttm_net_profit_million_rial  NUMERIC(24, 4),
    ttm_revenue_million_rial     NUMERIC(24, 4),
    -- Printed registered capital of the statement used, MILLIONS of Rial.
    capital_million_rial       NUMERIC(24, 4),
    -- How the figure was derived, kept for auditability.
    method                     TEXT,
    source_url                 TEXT,
    fetched_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ttm_earnings_period_end
    ON ttm_earnings (period_end);

COMMENT ON TABLE ttm_earnings IS
    'Trailing-twelve-month earnings per symbol, derived from one Codal interim letter as FY_prior + YTD_now - YTD_prior. Values in MILLIONS of Rial. Rows are only written when the printed capital matches shares_outstanding/1000, which proves the statement belongs to the issuer rather than a listed subsidiary.';
