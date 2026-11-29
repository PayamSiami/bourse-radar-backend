-- 0016_symbol_sector_margins_year.sql
-- Adds year column (Persian Solar Hijri) to symbol_sector_margins table.
-- Values: 1402, 1403, 1404, 1405 (Iranian calendar years)

DO $check_table$
DECLARE
    table_exists boolean;
    has_year boolean;
BEGIN
    -- Check if table exists
    SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'symbol_sector_margins'
    ) INTO table_exists;

    IF NOT table_exists THEN
        RAISE EXCEPTION 'symbol_sector_margins table does not exist — run migration 0008 first';
    END IF;

    -- Check if year column already exists
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'symbol_sector_margins' AND column_name = 'year'
    ) INTO has_year;

    -- Add year column if missing (VARCHAR with Persian year values check constraint)
    IF NOT has_year THEN
        EXECUTE 'ALTER TABLE symbol_sector_margins ADD COLUMN year VARCHAR(10) DEFAULT ''1405'' CHECK (year IN (''1402'', ''1403'', ''1404'', ''1405'', ''1406'') )';
        RAISE NOTICE 'Added column year to symbol_sector_margins';
    ELSE
        RAISE NOTICE 'Column year already exists';
    END IF;

    -- Add index on year for filtering
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_symbol_sector_margins_year ON symbol_sector_margins(year)';

    RAISE NOTICE 'Migration 0016: symbol_sector_margins year column added successfully';
END
$check_table$;