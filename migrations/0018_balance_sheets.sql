-- ── Balance sheet (صورت وضعیت مالی) from Codal ──────────────────
-- Enables P/B: PB = market_cap_rial / (equity_million_rial * 1e6)
--
-- Unit convention: Codal prints statements in MILLIONS of Rial.
-- Calibrated against TSETMC share counts, whose par value is 1,000 Rial:
--     printed_capital * 1e6  ==  shares_outstanding * 1000
-- so `*_million_rial` columns here are Codal's native printed figures.
--
-- Kept separate from quarterly_financials because the balance sheet is a
-- point-in-time snapshot (assets/equity/liabilities) while that table holds
-- period flows (revenue/net profit), and the two have different coverage:
-- many symbols publish a balance sheet for periods with no income row.
CREATE TABLE IF NOT EXISTS balance_sheets (
    symbol                  TEXT NOT NULL REFERENCES stocks(symbol) ON DELETE RESTRICT,
    -- Jalali period end exactly as published, e.g. "1405/06/31"
    period_end              TEXT NOT NULL,
    total_assets_million_rial   NUMERIC(30,2),
    equity_million_rial         NUMERIC(30,2),
    liabilities_million_rial    NUMERIC(30,2),
    capital_million_rial        NUMERIC(30,2),
    -- True when assets == equity + liabilities (the accounting identity).
    balanced                BOOLEAN NOT NULL DEFAULT FALSE,
    -- True when the parsed capital matched shares_outstanding / 1000, i.e.
    -- the row is the issuer's own statement rather than a subsidiary's.
    capital_verified        BOOLEAN NOT NULL DEFAULT FALSE,
    source_url              TEXT,
    fetched_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (symbol, period_end)
);

-- Valuation lookups read the newest period per symbol.
CREATE INDEX IF NOT EXISTS balance_sheets_symbol_period_idx
    ON balance_sheets (symbol, period_end DESC);

COMMENT ON COLUMN balance_sheets.equity_million_rial IS
    'جمع حقوق مالکانه — millions of Rial (Codal native unit); multiply by 1e6 for Rial.';
COMMENT ON COLUMN balance_sheets.capital_verified IS
    'Printed capital matched shares_outstanding/1000, proving this is the issuer''s own statement.';
