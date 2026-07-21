-- Enable PostGIS for Prisma shadow database
CREATE EXTENSION IF NOT EXISTS postgis;

-- Create a spatial index for Shops (using the geography type cast that matches our ST_DWithin query)
CREATE INDEX shops_location_idx ON shops USING GIST ( (ST_MakePoint(lng, lat)::geography) );

-- Create a spatial index for Riders
CREATE INDEX riders_location_idx ON riders USING GIST ( (ST_MakePoint(current_lng, current_lat)::geography) );