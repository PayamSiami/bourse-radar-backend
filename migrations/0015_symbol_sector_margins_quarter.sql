-- 0015_symbol_sector_margins_quarter.sql
-- Adds quarter column (Q1-Q4 select) to symbol_sector_margins and removes sector column.
-- Since AdminJS uses database: false (API-backed), this migration makes the quarter
-- field available in the database while keeping sector column (hidden from AdminJS).

DO $check_table$
DECLARE
    table_exists boolean;
    has_quarter boolean;
    has_sector boolean;
BEGIN
    -- Check if table exists
    SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'symbol_sector_margins'
    ) INTO table_exists;

    IF NOT table_exists THEN
        RAISE EXCEPTION 'symbol_sector_margins table does not exist — run migration 0008 first';
    END IF;

    -- Check if quarter column already exists
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'symbol_sector_margins' AND column_name = 'quarter'
    ) INTO has_quarter;

    -- Check if sector column exists
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'symbol_sector_margins' AND column_name = 'sector'
    ) INTO has_sector;

    -- Add quarter column if missing (VARCHAR with Q1-Q4 values)
    IF NOT has_quarter THEN
        EXECUTE 'ALTER TABLE symbol_sector_margins ADD COLUMN quarter VARCHAR(10) DEFAULT ''Q1'' CHECK (quarter IN (''Q1'', ''Q2'', ''Q3'', ''Q4'') )';
        RAISE NOTICE 'Added column quarter to symbol_sector_margins';
    ELSE
        RAISE NOTICE 'Column quarter already exists';
    END IF;

    -- Keep sector column as-is (AdminJS will hide it via resource config)
    -- No ALTER needed for sector — it remains in table but hidden from AdminJS
    IF has_sector THEN
        RAISE NOTICE 'Column sector exists — kept in table, hidden from AdminJS resource';
    ELSE
        RAISE NOTICE 'Column sector does not exist';
    END IF;

    -- Add index on quarter for filtering
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_symbol_sector_margins_quarter ON symbol_sector_margins(quarter)';

    RAISE NOTICE 'Migration 0015: symbol_sector_margins quarter column added successfully';
END
$check_table$;