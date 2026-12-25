-- Inventory import accepts GeoJSON (RFC 7946) beside Excel and CSV.
-- Additive: widen the file_format CHECK. Idempotent.
ALTER TABLE inventory_imports DROP CONSTRAINT IF EXISTS inventory_imports_file_format_check;
ALTER TABLE inventory_imports ADD CONSTRAINT inventory_imports_file_format_check
    CHECK (file_format IN ('xlsx', 'csv', 'geojson'));
