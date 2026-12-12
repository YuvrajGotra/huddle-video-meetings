import asyncio
import json
import secrets
from collections import deque
from dataclasses import dataclass
from urllib.parse import urlsplit

from fastapi import WebSocket, WebSocketDisconnect

from .config import ALLOWED_ORIGINS, TRUST_LOCAL_PROXY
from .models import Participant
from .repository import MeetingEnded, MeetingNotFound, Repository, timestamp, utc_now


MAX_MESSAGE_LENGTH = 128_000
MAX_CHAT_LENGTH = 1000


def origin_allowed(socket: WebSocket) -> bool:
    origin = socket.headers.get("origin")
    if not origin or origin in ALLOWED_ORIGINS:
        return True
    try:
        parsed = urlsplit(origin)
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    if parsed.netloc == socket.headers.get("host"):
        return True
    return (
        TRUST_LOCAL_PROXY
        and socket.client is not None
        and socket.client.host in ("127.0.0.1", "::1")
        and parsed.netloc == socket.headers.get("x-forwarded-host")
    )


async def receive_message(socket: WebSocket) -> dict:
    event = await socket.receive()
    if event["type"] == "websocket.disconnect":
        raise WebSocketDisconnect(event.get("code", 1000))
    text = event.get("text")
    if not isinstance(text, str) or len(text) > MAX_MESSAGE_LENGTH:
        raise ValueError("Send a JSON message within the size limit.")
    message = json.loads(text)
    if not isinstance(message, dict):
        raise ValueError("Send a JSON object.")
    return message


async def send(socket: WebSocket, message: dict) -> None:
    try:
        await asyncio.wait_for(socket.send_json(message), timeout=3)
    except (WebSocketDisconnect, OSError, RuntimeError, TimeoutError):
        pass


async def close(socket: WebSocket, code: int, reason: str) -> None:
    try:
        await socket.close(code=code, reason=reason)
    except (WebSocketDisconnect, OSError, RuntimeError):
        pass


@dataclass
class Peer:
    socket: WebSocket
    participant: Participant

    @property
    def id(self) -> str:
        return self.participant.id


class Room:
    def __init__(self, meeting_id: str, repository: Repository):
        self.meeting_id = meeting_id
        self.repository = repository
        self.peers: dict[str, Peer] = {}
        self.messages: deque[dict] = deque(maxlen=100)
        self.lock = asyncio.Lock()
        self.connections = 0

    async def broadcast(self, message: dict, excluding: str | None = None) -> None:
        await asyncio.gather(
            *(send(peer.socket, message) for peer in self.peers.values() if peer.id != excluding)
        )

    async def connect(self, socket: WebSocket, token: str) -> Peer | None:
        async with self.lock:
            try:
                participant = await asyncio.to_thread(
                    self.repository.connect_participant, self.meeting_id, token
                )
            except MeetingNotFound:
                await close(socket, 4404, "Meeting not found")
                return None
            except MeetingEnded:
                await close(socket, 4409, "Meeting has ended")
                return None
            if participant is None:
                await close(socket, 4401, "Participant token is invalid")
                return None

            old_peer = self.peers.pop(participant.id, None)
            if old_peer:
                await close(old_peer.socket, 4001, "Participant connected elsewhere")
                await self.broadcast({"type": "participant-left", "participantId": old_peer.id})

            peer = Peer(socket, participant)
            others = [other.participant.model_dump() for other in self.peers.values()]
            self.peers[peer.id] = peer
            await send(
                socket,
                {
                    "type": "joined",
                    "self": participant.model_dump(),
                    "participants": others,
                    "messages": list(self.messages),
                },
            )
            await self.broadcast(
                {"type": "participant-joined", "participant": participant.model_dump()}, excluding=peer.id
            )
            return peer

    async def disconnect(self, peer: Peer) -> None:
        async with self.lock:
            if self.peers.get(peer.id) is not peer:
                return
            self.peers.pop(peer.id)
            await asyncio.to_thread(self.repository.leave_participant, peer.id)
            await self.broadcast({"type": "participant-left", "participantId": peer.id})

    async def update_media(self, peer: Peer, muted: bool, video: bool) -> None:
        if peer.participant.muted == muted and peer.participant.video == video:
            return
        peer.participant.muted = muted
        peer.participant.video = video
        await self.broadcast({"type": "participant-updated", "participant": peer.participant.model_dump()})

    async def chat(self, peer: Peer, value: object) -> None:
        if not isinstance(value, str) or not 1 <= len(value.strip()) <= MAX_CHAT_LENGTH:
            await send(peer.socket, {"type": "error", "message": "Use 1 to 1,000 characters for a message."})
            return
        message = {
            "id": secrets.token_hex(12),
            "participantId": peer.id,
            "displayName": peer.participant.displayName,
            "text": value.strip(),
            "sentAt": timestamp(utc_now()),
        }
        self.messages.append(message)
        await self.broadcast({"type": "chat", "message": message})

    async def moderate(self, peer: Peer, action: str, participant_id: object) -> None:
        if peer.participant.role != "host":
            await send(peer.socket, {"type": "error", "message": "Only the host has this control."})
            return
        if action == "mute-all":
            for target in self.peers.values():
                if target is not peer:
                    await send(target.socket, {"type": "force-mute"})
                    await self.update_media(target, muted=True, video=target.participant.video)
        elif action == "remove":
            target = self.peers.get(participant_id) if isinstance(participant_id, str) else None
            if target is None or target is peer:
                return
            await asyncio.to_thread(self.repository.remove_participant, target.id)
            self.peers.pop(target.id)
            await send(target.socket, {"type": "removed"})
            await close(target.socket, 4003, "The host removed you")
            await self.broadcast({"type": "participant-left", "participantId": target.id})
        elif action == "end":
            await asyncio.to_thread(self.repository.end_meeting, self.meeting_id)
            await self.broadcast({"type": "ended"})
            await asyncio.gather(
                *(close(target.socket, 4000, "The meeting has ended") for target in self.peers.values())
            )
            self.peers.clear()

    async def handle_message(self, peer: Peer, message: dict) -> None:
        async with self.lock:
            if self.peers.get(peer.id) is not peer:
                return
            action = message.get("type")
            if action == "signal":
                target_id = message.get("to")
                target = self.peers.get(target_id) if isinstance(target_id, str) else None
                data = message.get("data")
                if target is not None and isinstance(data, dict):
                    await send(target.socket, {"type": "signal", "from": peer.id, "data": data})
            elif action == "media":
                muted = message.get("muted")
                video = message.get("video")
                if isinstance(muted, bool) and isinstance(video, bool):
                    await self.update_media(peer, muted, video)
            elif action == "chat":
                await self.chat(peer, message.get("text"))
            elif action in ("mute-all", "remove", "end"):
                await self.moderate(peer, action, message.get("participantId"))

    async def run(self, socket: WebSocket, token: str) -> None:
        peer = await self.connect(socket, token)
        if peer is None:
            return
        try:
            while True:
                try:
                    message = await receive_message(socket)
                except ValueError:
                    await send(socket, {"type": "error", "message": "Invalid room message."})
                    continue
                await self.handle_message(peer, message)
        except WebSocketDisconnect:
            pass
        finally:
            await self.disconnect(peer)


class RoomHub:
    def __init__(self, repository: Repository):
        self.repository = repository
        self.rooms: dict[str, Room] = {}

    async def handle(self, meeting_id: str, socket: WebSocket) -> None:
        if not origin_allowed(socket):
            await close(socket, 4403, "Origin is not allowed")
            return
        await socket.accept()
        try:
            first = await asyncio.wait_for(receive_message(socket), timeout=10)
        except WebSocketDisconnect:
            return
        except (ValueError, TimeoutError):
            await close(socket, 4400, "Send a join message first")
            return
        token = first.get("participantToken")
        if first.get("type") != "join" or not isinstance(token, str) or not 1 <= len(token) <= 128:
            await close(socket, 4400, "Send a join message first")
            return

        room = self.rooms.get(meeting_id)
        if room is None:
            room = self.rooms[meeting_id] = Room(meeting_id, self.repository)
        room.connections += 1
        try:
            await room.run(socket, token)
        finally:
            room.connections -= 1
            if not room.connections:
                self.rooms.pop(meeting_id, None)
