-- 0017_monthly_sales_detail_columns.sql
-- Promote the Codal monthly-report detail fields (ytdSalesTotal,
-- priorYtdSalesTotal, periodEnd) to real columns on monthly_sales so they
-- can be read/displayed by AdminJS without unwrapping the JSONB `detail`.
-- All Rial/promoted values are kept as plain copies of the values that
-- already live inside `detail`; existing rows can be backfilled later.

DO $check_table$
DECLARE
    table_exists boolean;
    has_ytd_total      boolean;
    has_prior_ytd_total boolean;
    has_period_end     boolean;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'monthly_sales'
    ) THEN
        RAISE EXCEPTION 'monthly_sales table does not exist — run migration 0001 first';
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'monthly_sales' AND column_name = 'ytd_total_rial'
    ) INTO has_ytd_total;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'monthly_sales' AND column_name = 'prior_ytd_total_rial'
    ) INTO has_prior_ytd_total;

    IF NOT has_ytd_total THEN
        EXECUTE 'ALTER TABLE monthly_sales ADD COLUMN ytd_total_rial NUMERIC(30,2)';
        RAISE NOTICE 'Added column ytd_total_rial to monthly_sales';
    ELSE
        RAISE NOTICE 'Column ytd_total_rial already exists';
    END IF;

    IF NOT has_prior_ytd_total THEN
        EXECUTE 'ALTER TABLE monthly_sales ADD COLUMN prior_ytd_total_rial NUMERIC(30,2)';
        RAISE NOTICE 'Added column prior_ytd_total_rial to monthly_sales';
    ELSE
        RAISE NOTICE 'Column prior_ytd_total_rial already exists';
    END IF;

    RAISE NOTICE 'Migration 0017: monthly_sales detail columns added successfully';
END
$check_table$;