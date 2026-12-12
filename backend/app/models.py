from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints


MeetingId = Annotated[str, StringConstraints(pattern=r"^[0-9]{10}$")]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class MeetingInput(BaseModel):
    title: Title = "Instant meeting"
    description: Description = ""
    scheduledAt: AwareDatetime | None = None
    durationMinutes: int = Field(default=30, ge=1, le=1440)


class Meeting(BaseModel):
    id: MeetingId
    title: str
    description: str
    scheduledAt: str | None
    durationMinutes: int
    status: Literal["scheduled", "active", "ended"]
    createdAt: str
    startedAt: str | None
    endedAt: str | None
    invitePath: str
    hostToken: str | None = None


class MeetingList(BaseModel):
    upcoming: list[Meeting]
    recent: list[Meeting]


class MeetingCreated(BaseModel):
    meeting: Meeting
    hostToken: str


class JoinInput(BaseModel):
    displayName: Name
    hostToken: Annotated[str, StringConstraints(max_length=128)] | None = None


class Participant(BaseModel):
    id: str
    displayName: str
    role: Literal["host", "guest"]
    muted: bool = True
    video: bool = False


class RoomJoined(BaseModel):
    meeting: Meeting
    participant: Participant
    participantToken: str
