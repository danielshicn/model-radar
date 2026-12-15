CREATE INDEX models_by_standard_id ON models(json_extract(data, '$.standardId'), site) WHERE active = 1;
CREATE INDEX batches_by_site_and_time ON batches(site, started_at DESC);
