"use client";

import { useEffect, useRef, useState } from "react";
import type { JoinResponse } from "./api";
import { PeerMedia, websocketUrl, type ChatMessage, type Participant, type RoomCommand, type RoomEvent } from "./room-signaling";

type MediaKind = "audio" | "video";
type RoomStatus = "connecting" | "connected" | "disconnected" | "removed" | "ended" | "invalid" | "superseded";
type Connection = {
  socket: WebSocket;
  peers: PeerMedia;
  tracks: Record<MediaKind, MediaStreamTrack | null>;
  mediaVersion: Record<MediaKind, number>;
};

const closeStatus: Record<number, RoomStatus> = {
  4000: "ended",
  4001: "superseded",
  4003: "removed",
  4401: "invalid",
  4404: "invalid",
  4409: "ended",
};

function deviceError(kind: MediaKind, error: unknown) {
  const device = kind === "audio" ? "microphone" : "camera";
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return `Allow access to your ${device} in your browser and try again.`;
    if (error.name === "NotFoundError") return `No ${device} was found. Connect one and try again.`;
    if (error.name === "NotReadableError") return `Your ${device} is unavailable. Check whether another app is using it.`;
  }
  return `Could not turn on your ${device}. Check your browser and device settings.`;
}

export function useRoom(meetingId: string, session: JoinResponse) {
  const connection = useRef<Connection | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [self, setSelf] = useState(session.participant);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const [microphone, setMicrophone] = useState(false);
  const [pendingDevices, setPendingDevices] = useState({ audio: false, video: false });
  const [error, setError] = useState("");

  useEffect(() => {
    let socket: WebSocket;
    try {
      socket = new WebSocket(websocketUrl(meetingId));
    } catch {
      setStatus("disconnected");
      setError("The meeting service could not be reached.");
      return;
    }

    let active = true;
    let terminalStatus: RoomStatus | undefined;
    const send = (command: RoomCommand) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(command));
    };
    const peers = new PeerMedia(send, (participantId, stream) => {
      if (!active) return;
      setStreams((current) => {
        const next = { ...current };
        if (stream) next[participantId] = stream;
        else delete next[participantId];
        return next;
      });
    }, (message) => { if (active) setError(message); });
    const context: Connection = {
      socket,
      peers,
      tracks: { audio: null, video: null },
      mediaVersion: { audio: 0, video: 0 },
    };
    connection.current = context;

    const timeout = window.setTimeout(() => {
      setError("The meeting service took too long to respond.");
      socket.close();
    }, 12000);

    socket.onopen = () => {
      if (active) send({ type: "join", participantToken: session.participantToken });
      else socket.close();
    };
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      if (!active) return;
      const event: RoomEvent = JSON.parse(data);
      switch (event.type) {
        case "joined":
          window.clearTimeout(timeout);
          setSelf(event.self);
          setParticipants(event.participants.filter((person) => person.id !== event.self.id));
          setMessages(event.messages);
          setStatus("connected");
          send({ type: "media", muted: true, video: false });
          for (const person of event.participants) {
            if (person.id !== event.self.id) void peers.call(person.id);
          }
          break;
        case "participant-joined":
        case "participant-updated":
          if (event.participant.id === session.participant.id) {
            setSelf(event.participant);
          } else {
            setParticipants((current) => {
              const next = current.slice();
              const index = next.findIndex((person) => person.id === event.participant.id);
              if (index === -1) next.push(event.participant);
              else next[index] = event.participant;
              return next;
            });
          }
          break;
        case "participant-left":
          peers.remove(event.participantId);
          setParticipants((current) => current.filter((person) => person.id !== event.participantId));
          break;
        case "signal":
          peers.receive(event.from, event.data);
          break;
        case "chat":
          setMessages((current) => [...current, event.message]);
          break;
        case "force-mute":
          void turnOff(context, "audio").catch(() => {});
          setMicrophone(false);
          setPendingDevices((current) => ({ ...current, audio: false }));
          setError("Your microphone was muted by the host.");
          break;
        case "removed":
        case "ended":
          terminalStatus = event.type;
          socket.close();
          break;
        case "error":
          setError(event.message);
          break;
      }
    };
    socket.onclose = ({ code }) => {
      window.clearTimeout(timeout);
      if (!active) return;
      connection.current = null;
      peers.close();
      context.tracks.audio?.stop();
      context.tracks.video?.stop();
      setCamera(null);
      setMicrophone(false);
      setPendingDevices({ audio: false, video: false });
      setStatus(terminalStatus ?? closeStatus[code] ?? "disconnected");
    };

    return () => {
      active = false;
      window.clearTimeout(timeout);
      if (connection.current === context) connection.current = null;
      if (socket.readyState === WebSocket.OPEN) socket.close();
      peers.close();
      context.tracks.audio?.stop();
      context.tracks.video?.stop();
    };
  }, [attempt, meetingId, session.participant.id, session.participantToken]);

  function reconnect() {
    setStatus("connecting");
    setError("");
    setParticipants([]);
    setAttempt((previous) => previous + 1);
  }

  function command(message: RoomCommand) {
    const socket = connection.current?.socket;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  function publishMedia(context: Connection, kind: MediaKind) {
    const { audio, video } = context.tracks;
    if (kind === "audio") setMicrophone(Boolean(audio));
    if (kind === "video") setCamera(video ? new MediaStream([video]) : null);
    command({ type: "media", muted: !audio, video: Boolean(video) });
  }

  async function toggleDevice(kind: MediaKind) {
    const context = connection.current;
    if (!context || status !== "connected" || pendingDevices[kind]) return;
    setError("");
    setPendingDevices((current) => ({ ...current, [kind]: true }));
    let request = ++context.mediaVersion[kind];
    try {
      if (context.tracks[kind]) {
        const stopping = turnOff(context, kind);
        request = context.mediaVersion[kind];
        publishMedia(context, kind);
        await stopping;
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera and microphone access requires HTTPS or localhost.");
        return;
      }
      const captured = await navigator.mediaDevices.getUserMedia(kind === "audio"
        ? { audio: true }
        : { video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      const track = captured.getTracks()[0];
      if (connection.current !== context || request !== context.mediaVersion[kind]) {
        track.stop();
        return;
      }
      context.tracks[kind] = track;
      try {
        await context.peers.replace(kind, track);
      } catch (failure) {
        if (context.tracks[kind] === track) context.tracks[kind] = null;
        track.stop();
        throw failure;
      }
      if (connection.current !== context || request !== context.mediaVersion[kind]) return;
      track.onended = () => {
        if (connection.current !== context || context.tracks[kind] !== track) return;
        void turnOff(context, kind).catch(() => {});
        publishMedia(context, kind);
      };
      publishMedia(context, kind);
    } catch (failure) {
      if (connection.current === context && request === context.mediaVersion[kind]) setError(deviceError(kind, failure));
    } finally {
      if (connection.current === context && request === context.mediaVersion[kind]) {
        setPendingDevices((current) => ({ ...current, [kind]: false }));
      }
    }
  }

  return {
    self, participants, messages, streams, camera, microphone, pendingDevices,
    status, error, setError, reconnect, toggleDevice, command,
  };
}

function turnOff(context: Connection, kind: MediaKind) {
  context.mediaVersion[kind] += 1;
  context.tracks[kind]?.stop();
  context.tracks[kind] = null;
  return context.peers.replace(kind, null);
}
