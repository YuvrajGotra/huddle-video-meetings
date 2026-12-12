from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import FastAPI, Header, HTTPException, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import ALLOWED_ORIGINS, DATABASE_PATH
from .models import JoinInput, Meeting, MeetingCreated, MeetingId, MeetingInput, MeetingList, RoomJoined
from .repository import InvalidHostToken, MeetingEnded, MeetingNotFound, Repository, utc_now
from .rooms import RoomHub


WorkspaceKey = Annotated[str | None, Header(pattern=r"^[A-Za-z0-9_-]{20,128}$")]
repository = Repository(DATABASE_PATH)
rooms = RoomHub(repository)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    repository.initialize()
    yield


app = FastAPI(title="Huddle API", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(ALLOWED_ORIGINS),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Workspace-Key"],
)


@app.middleware("http")
async def disable_caching(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/meetings"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(MeetingNotFound)
async def missing_meeting(_request: Request, _exc: MeetingNotFound):
    return JSONResponse(status_code=404, content={"detail": "Meeting not found."})


@app.exception_handler(MeetingEnded)
async def ended_meeting(_request: Request, _exc: MeetingEnded):
    return JSONResponse(status_code=409, content={"detail": "This meeting has ended."})


@app.exception_handler(InvalidHostToken)
async def invalid_host_token(_request: Request, _exc: InvalidHostToken):
    return JSONResponse(status_code=403, content={"detail": "This meeting’s host link is invalid."})


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/meetings", response_model_exclude_unset=True)
def list_meetings(x_workspace_key: WorkspaceKey = None) -> MeetingList:
    return repository.list_meetings(x_workspace_key)


@app.post("/api/meetings", status_code=201, response_model_exclude_unset=True)
def create_meeting(info: MeetingInput, x_workspace_key: WorkspaceKey = None) -> MeetingCreated:
    if info.scheduledAt is not None and info.scheduledAt <= utc_now():
        raise HTTPException(status_code=422, detail="Choose a meeting time in the future.")
    return repository.create_meeting(x_workspace_key, info)


@app.get("/api/meetings/{meeting_id}", response_model_exclude_unset=True)
def get_meeting(meeting_id: MeetingId) -> Meeting:
    return repository.get_meeting(meeting_id)


@app.post("/api/meetings/{meeting_id}/join", response_model_exclude_unset=True)
def join_meeting(meeting_id: MeetingId, info: JoinInput) -> RoomJoined:
    return repository.join_meeting(meeting_id, info.displayName, info.hostToken)


@app.websocket("/ws/meetings/{meeting_id}")
async def meeting_socket(socket: WebSocket, meeting_id: MeetingId):
    await rooms.handle(meeting_id, socket)
