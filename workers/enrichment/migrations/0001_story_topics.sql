CREATE TABLE story_topics (
    story_id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    hostname TEXT NOT NULL,
    vocabulary INTEGER NOT NULL,
    topics TEXT NOT NULL,
    kind TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX story_topics_updated ON story_topics(updated_at DESC);

CREATE TABLE topic_runs (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    lease_until INTEGER NOT NULL DEFAULT 0,
    pause_until INTEGER NOT NULL DEFAULT 0,
    attempted INTEGER NOT NULL DEFAULT 0,
    labeled INTEGER NOT NULL DEFAULT 0,
    input_tokens INTEGER NOT NULL DEFAULT 0
);
INSERT INTO topic_runs (id) VALUES (1);

CREATE TABLE topic_attempts (
    story_id INTEGER PRIMARY KEY,
    attempts INTEGER NOT NULL,
    retry_after INTEGER NOT NULL
);
