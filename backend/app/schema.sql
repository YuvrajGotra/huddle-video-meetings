CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    seeded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY CHECK (length(id) = 10 AND id NOT GLOB '*[^0-9]*'),
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    host_token_hash TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    scheduled_at TEXT,
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
    status TEXT NOT NULL CHECK (status IN ('scheduled', 'active', 'ended')),
    created_at TEXT NOT NULL,
    started_at TEXT,
    ended_at TEXT,
    CHECK (status != 'scheduled' OR scheduled_at IS NOT NULL),
    CHECK (status != 'active' OR started_at IS NOT NULL),
    CHECK (status != 'ended' OR ended_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS meetings_workspace_schedule_idx
    ON meetings(workspace_id, status, scheduled_at);

CREATE TABLE IF NOT EXISTS participants (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('host', 'guest')),
    created_at TEXT NOT NULL,
    first_joined_at TEXT,
    last_left_at TEXT,
    revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS participants_meeting_idx ON participants(meeting_id);
