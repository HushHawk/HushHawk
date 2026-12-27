-- Property panel speed: find a property's parcel and the owner's other parcels without scanning the whole county roll.
CREATE INDEX IF NOT EXISTS county_parcels_property ON intel.county_parcels (property_id) WHERE property_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS county_parcels_owner ON intel.county_parcels (county_code, owner_name) WHERE on_roll;
