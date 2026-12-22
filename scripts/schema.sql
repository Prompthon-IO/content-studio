BEGIN;
CREATE SCHEMA IF NOT EXISTS studio;
CREATE TABLE IF NOT EXISTS studio.versions(
 team uuid NOT NULL, source text NOT NULL, version int NOT NULL CHECK(version>0), payload jsonb NOT NULL,
 author uuid NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(team,source,version)
);
ALTER TABLE studio.versions ADD COLUMN IF NOT EXISTS blog_base uuid;
CREATE TABLE IF NOT EXISTS studio.releases(
 team uuid NOT NULL, source text NOT NULL, version int NOT NULL, channel text NOT NULL,
 remote_id text NOT NULL, url text NOT NULL, author uuid NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(team,source,version,channel),
 FOREIGN KEY(team,source,version) REFERENCES studio.versions(team,source,version)
);
CREATE TABLE IF NOT EXISTS studio.channel_settings(
 team uuid NOT NULL, channel text NOT NULL, version int NOT NULL CHECK(version>0),
 data jsonb NOT NULL, author uuid NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(team,channel,version)
);
COMMIT;
