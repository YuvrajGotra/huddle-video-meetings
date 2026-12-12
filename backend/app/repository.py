import hashlib
import hmac
import secrets
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path

from .models import Meeting, MeetingCreated, MeetingInput, MeetingList, Participant, RoomJoined


SCHEMA_PATH = Path(__file__).with_name("schema.sql")


class MeetingNotFound(Exception):
    """No meeting exists for this ID."""


class MeetingEnded(Exception):
    """An ended meeting cannot be joined."""


class InvalidHostToken(Exception):
    """The supplied host token does not belong to this meeting."""


def utc_now() -> datetime:
    return datetime.now(UTC)


def timestamp(value: datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def workspace_id_for(key: str | None) -> str:
    return token_hash(key) if key is not None else "local-demo"


def new_host_token(meeting_id: str, workspace_key: str | None) -> str:
    if workspace_key is None:
        return secrets.token_urlsafe(32)
    # Owners can retrieve this capability after a reload without storing it in SQLite.
    message = f"huddle/meeting-host/{meeting_id}".encode("ascii")
    return hmac.digest(workspace_key.encode("ascii"), message, "sha256").hex()


def as_meeting(row: sqlite3.Row) -> Meeting:
    return Meeting(
        id=row["id"],
        title=row["title"],
        description=row["description"],
        scheduledAt=row["scheduled_at"],
        durationMinutes=row["duration_minutes"],
        status=row["status"],
        createdAt=row["created_at"],
        startedAt=row["started_at"],
        endedAt=row["ended_at"],
        invitePath=f"/join/{row['id']}",
    )


class Repository:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))

    @staticmethod
    def _get_meeting(db: sqlite3.Connection, meeting_id: str) -> sqlite3.Row:
        meeting = db.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
        if meeting is None:
            raise MeetingNotFound
        return meeting

    def _insert_meeting(
        self,
        db: sqlite3.Connection,
        workspace_id: str,
        workspace_key: str | None,
        info: MeetingInput,
        created_at: datetime,
        started_at: datetime | None = None,
        ended_at: datetime | None = None,
    ) -> MeetingCreated:
        status = "scheduled"
        if ended_at:
            status = "ended"
        elif started_at:
            status = "active"

        # An ID collision is harmless. The write transaction reserves the winning ID.
        while True:
            meeting_id = str(secrets.randbelow(9_000_000_000) + 1_000_000_000)
            host_token = new_host_token(meeting_id, workspace_key)
            inserted = db.execute(
                """
                INSERT INTO meetings (
                    id, workspace_id, host_token_hash, title, description, scheduled_at,
                    duration_minutes, status, created_at, started_at, ended_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO NOTHING
                """,
                (
                    meeting_id,
                    workspace_id,
                    token_hash(host_token),
                    info.title,
                    info.description,
                    timestamp(info.scheduledAt) if info.scheduledAt else None,
                    info.durationMinutes,
                    status,
                    timestamp(created_at),
                    timestamp(started_at) if started_at else None,
                    timestamp(ended_at) if ended_at else None,
                ),
            )
            if inserted.rowcount:
                return MeetingCreated(meeting=as_meeting(self._get_meeting(db, meeting_id)), hostToken=host_token)

    def _seed_workspace(self, db: sqlite3.Connection, key: str | None) -> str:
        workspace_id = workspace_id_for(key)
        exists = db.execute("SELECT 1 FROM workspaces WHERE id = ?", (workspace_id,)).fetchone()
        if exists:
            return workspace_id

        now = utc_now()
        inserted = db.execute(
            "INSERT INTO workspaces (id, seeded_at) VALUES (?, ?) ON CONFLICT(id) DO NOTHING",
            (workspace_id, timestamp(now)),
        )
        if not inserted.rowcount:
            return workspace_id

        midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
        samples = [
            ("Design sync", "Review in-progress designs and plan the next handoff.", 1, 10, 30),
            ("Product planning", "Align on priorities and owners for the next release.", 3, 14, 60),
            ("Weekly team standup", "Share updates, blockers, and next steps.", -1, 10, 15),
            ("Project kickoff", "Agree on the scope, milestones, and responsibilities.", -3, 11, 45),
        ]
        for title, description, days, hour, duration in samples:
            scheduled_at = midnight + timedelta(days=days, hours=hour)
            info = MeetingInput(
                title=title, description=description, scheduledAt=scheduled_at, durationMinutes=duration
            )
            created_at = min(now, scheduled_at - timedelta(days=1))
            started_at = scheduled_at if days < 0 else None
            ended_at = scheduled_at + timedelta(minutes=duration) if days < 0 else None
            self._insert_meeting(db, workspace_id, key, info, created_at, started_at, ended_at)
        return workspace_id

    def list_meetings(self, workspace_key: str | None) -> MeetingList:
        with self.connection() as db:
            workspace_id = self._seed_workspace(db, workspace_key)
            now = timestamp(utc_now())
            upcoming = db.execute(
                """
                SELECT * FROM meetings
                WHERE workspace_id = ? AND status = 'scheduled' AND scheduled_at >= ?
                ORDER BY scheduled_at, id
                """,
                (workspace_id, now),
            ).fetchall()
            recent = db.execute(
                """
                SELECT * FROM meetings
                WHERE workspace_id = ? AND (status != 'scheduled' OR scheduled_at < ?)
                ORDER BY COALESCE(ended_at, started_at, scheduled_at, created_at) DESC, id
                """,
                (workspace_id, now),
            ).fetchall()

        def for_owner(row: sqlite3.Row) -> Meeting:
            meeting = as_meeting(row)
            if workspace_key and meeting.status != "ended":
                meeting.hostToken = new_host_token(meeting.id, workspace_key)
            return meeting

        return MeetingList(
            upcoming=[for_owner(row) for row in upcoming],
            recent=[for_owner(row) for row in recent],
        )

    def create_meeting(self, workspace_key: str | None, info: MeetingInput) -> MeetingCreated:
        with self.connection() as db:
            workspace_id = self._seed_workspace(db, workspace_key)
            now = utc_now()
            started_at = None if info.scheduledAt else now
            return self._insert_meeting(db, workspace_id, workspace_key, info, now, started_at)

    def get_meeting(self, meeting_id: str) -> Meeting:
        with self.connection() as db:
            return as_meeting(self._get_meeting(db, meeting_id))

    def join_meeting(self, meeting_id: str, name: str, host_token: str | None) -> RoomJoined:
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            meeting = self._get_meeting(db, meeting_id)
            if meeting["status"] == "ended":
                raise MeetingEnded
            if host_token is not None and not hmac.compare_digest(
                token_hash(host_token), meeting["host_token_hash"]
            ):
                raise InvalidHostToken

            participant = Participant(
                id=secrets.token_hex(16),
                displayName=name,
                role="host" if host_token is not None else "guest",
                muted=True,
                video=False,
            )
            participant_token = secrets.token_urlsafe(32)
            db.execute(
                """
                INSERT INTO participants (id, meeting_id, token_hash, display_name, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    participant.id,
                    meeting_id,
                    token_hash(participant_token),
                    participant.displayName,
                    participant.role,
                    timestamp(utc_now()),
                ),
            )
            return RoomJoined(
                meeting=as_meeting(meeting), participant=participant, participantToken=participant_token
            )

    def connect_participant(self, meeting_id: str, token: str) -> Participant | None:
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            meeting = self._get_meeting(db, meeting_id)
            if meeting["status"] == "ended":
                raise MeetingEnded
            row = db.execute(
                """
                SELECT id, display_name, role FROM participants
                WHERE meeting_id = ? AND token_hash = ? AND revoked_at IS NULL
                """,
                (meeting_id, token_hash(token)),
            ).fetchone()
            if row is None:
                return None

            now = timestamp(utc_now())
            db.execute(
                """
                UPDATE participants SET first_joined_at = COALESCE(first_joined_at, ?), last_left_at = NULL
                WHERE id = ?
                """,
                (now, row["id"]),
            )
            if row["role"] == "host" and meeting["status"] == "scheduled":
                db.execute("UPDATE meetings SET status = 'active', started_at = ? WHERE id = ?", (now, meeting_id))
            return Participant(id=row["id"], displayName=row["display_name"], role=row["role"])

    def leave_participant(self, participant_id: str) -> None:
        with self.connection() as db:
            db.execute(
                "UPDATE participants SET last_left_at = ? WHERE id = ?",
                (timestamp(utc_now()), participant_id),
            )

    def remove_participant(self, participant_id: str) -> None:
        with self.connection() as db:
            now = timestamp(utc_now())
            db.execute(
                "UPDATE participants SET revoked_at = ?, last_left_at = ? WHERE id = ?",
                (now, now, participant_id),
            )

    def end_meeting(self, meeting_id: str) -> None:
        with self.connection() as db:
            now = timestamp(utc_now())
            db.execute("UPDATE meetings SET status = 'ended', ended_at = ? WHERE id = ?", (now, meeting_id))
            db.execute(
                """
                UPDATE participants SET last_left_at = ?
                WHERE meeting_id = ? AND first_joined_at IS NOT NULL AND last_left_at IS NULL
                """,
                (now, meeting_id),
            )
