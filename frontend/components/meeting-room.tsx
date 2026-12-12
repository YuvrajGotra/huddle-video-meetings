"use client";

import {
  ArrowLeft, Check, Copy, Link2, LoaderCircle, Maximize, MessageSquare, Mic, MicOff, Minimize,
  PhoneOff, Send, Users, Video, VideoOff, X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { copyText, formattedId, makeInviteUrl, type JoinResponse } from "../lib/api";
import type { Participant } from "../lib/room-signaling";
import { useRoom } from "../lib/use-room";
import styles from "./meeting-room.module.css";

const avatarColors = [
  { backgroundColor: "#e0d3ee", color: "#413358" },
  { backgroundColor: "#c1ddcf", color: "#244637" },
  { backgroundColor: "#c8daed", color: "#30475e" },
  { backgroundColor: "#eccbc8", color: "#563330" },
  { backgroundColor: "#eed9b6", color: "#524126" },
];
type Panel = "participants" | "chat";
type DialogState = "invite" | "leave" | { participant: Participant };

export default function MeetingRoom({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const [session, setSession] = useState<JoinResponse | null>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(`huddle-room-session:${meetingId}`);
      const value = saved ? JSON.parse(saved) as JoinResponse : null;
      if (value?.participantToken && value.meeting.id === meetingId) {
        setSession(value);
        return;
      }
    } catch {
      // A missing or invalid room session sends the visitor through the join form.
    }
    router.replace(`/join/${encodeURIComponent(meetingId)}`);
  }, [meetingId, router]);

  if (session) return <ConnectedRoom meetingId={meetingId} session={session} />;
  return <main className={styles.loading}><LoaderCircle aria-hidden="true" /> Opening meeting…</main>;
}

function ConnectedRoom({ meetingId, session }: { meetingId: string; session: JoinResponse }) {
  const router = useRouter();
  const room = useRoom(meetingId, session);
  const shell = useRef<HTMLElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const inviteInput = useRef<HTMLInputElement>(null);
  const panelTitle = useRef<HTMLHeadingElement>(null);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [chatDraft, setChatDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const status = room.status;
  const connected = status === "connected";
  const isHost = room.self.role === "host";
  const people = [room.self, ...room.participants];
  const displayId = formattedId(meetingId);

  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => {
    if (panel === "chat") chatEnd.current?.scrollIntoView({ block: "end" });
  }, [panel, room.messages.length]);

  useEffect(() => {
    if (panel) panelTitle.current?.focus();
  }, [panel]);

  useEffect(() => {
    if (room.status === "removed" || room.status === "ended" || room.status === "invalid") {
      sessionStorage.removeItem(`huddle-room-session:${meetingId}`);
    }
  }, [meetingId, room.status]);

  function go(path: string) {
    sessionStorage.removeItem(`huddle-room-session:${meetingId}`);
    router.replace(path);
  }

  function togglePanel(next: Panel, trigger: HTMLButtonElement) {
    panelTrigger.current = trigger;
    setPanel(panel === next ? null : next);
  }

  function closePanel() {
    setPanel(null);
    panelTrigger.current?.focus();
  }

  function openInvite() {
    setInviteLink(makeInviteUrl(session.meeting));
    setCopied(false);
    setDialog("invite");
  }

  async function copyInvite() {
    try {
      await copyText(inviteLink);
      setCopied(true);
    } catch {
      inviteInput.current?.focus();
      inviteInput.current?.select();
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (shell.current?.requestFullscreen) await shell.current.requestFullscreen();
      else room.setError("Fullscreen is unavailable in this browser.");
    } catch {
      room.setError("Fullscreen is unavailable right now.");
    }
  }

  function sendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = chatDraft.trim();
    if (text && room.command({ type: "chat", text })) setChatDraft("");
  }

  const exitMessages = {
    connecting: ["Connecting to your meeting", "You’ll see the other participants when you’re connected."],
    disconnected: ["Connection interrupted", "Check your connection and try to rejoin the meeting."],
    removed: ["You were removed", "The host removed you from this meeting."],
    ended: ["Meeting ended", "The host ended this meeting for everyone."],
    invalid: ["This room is unavailable", "Return to the join page to enter the meeting again."],
    superseded: ["Meeting opened in another tab", "Your active meeting is in the other tab."],
  };

  return (
    <main className={styles.shell} ref={shell}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <span className="brand-mark" role="img" aria-label="Huddle"><i /><i /><i /></span>
          <div className={styles.meetingInfo}>
            <h1>{session.meeting.title}</h1>
            <button className={styles.meetingId} onClick={openInvite}>Meeting ID {displayId}</button>
          </div>
        </div>
        <div className={styles.headerActions}>
          <span className={styles.connectionStatus}><i data-live={connected} />{connected ? "In meeting" : "Meeting room"}</span>
          <button className={styles.iconButton} onClick={toggleFullscreen} aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"} title={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}>
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </header>

      {room.error && <div className={styles.notice} role="status"><span>{room.error}</span><button className={styles.iconButton} onClick={() => room.setError("")} aria-label="Dismiss message"><X size={17} /></button></div>}

      {connected ? (
        <div className={styles.body}>
          <section className={styles.stage} aria-label="Participant videos" data-solo={people.length === 1}>
            {people.map((person) => {
              const local = person.id === room.self.id;
              return <VideoTile key={person.id}
                participant={person}
                stream={local ? room.camera : room.streams[person.id]}
                local={local}
                muted={local ? !room.microphone : person.muted}
                video={local ? Boolean(room.camera) : person.video}
              />;
            })}
          </section>

          {panel && (
            <aside className={styles.panel} id="room-panel" aria-labelledby="room-panel-title" onKeyDown={(event) => {
              if (event.key === "Escape") closePanel();
            }}>
              <header className={styles.panelHeader}>
                <h2 id="room-panel-title" ref={panelTitle} tabIndex={-1}>{panel === "participants" ? `Participants (${people.length})` : "Meeting chat"}</h2>
                <button className={styles.iconButton} onClick={closePanel} aria-label="Close panel"><X size={18} /></button>
              </header>
              {panel === "participants" ? (
                <>
                  <ul className={styles.roster}>
                    {people.map((person) => {
                      const local = person.id === room.self.id;
                      const muted = local ? !room.microphone : person.muted;
                      return <li key={person.id}>
                        <Avatar name={person.displayName} />
                        <div className={styles.rosterName}>{person.displayName}{local && <span> (You)</span>}{person.role === "host" && <small>Host</small>}</div>
                        {muted ? <MicOff size={16} aria-label="Muted" /> : <Mic size={16} aria-label="Unmuted" />}
                        {isHost && !local && person.role === "guest" && <button className={styles.remove} onClick={() => setDialog({ participant: person })} aria-label={`Remove ${person.displayName}`}>Remove</button>}
                      </li>;
                    })}
                  </ul>
                  <div className={styles.rosterFooter}>
                    <button className={styles.secondary} onClick={openInvite}><Link2 size={16} /> Invite</button>
                    {isHost && <button className={styles.secondary} disabled={!room.participants.length} onClick={() => {
                      if (room.command({ type: "mute-all" })) room.setError("Mute request sent to participants.");
                    }}><MicOff size={16} /> Mute all</button>}
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.chatMessages} role="log" aria-label="Messages">
                    {!room.messages.length && <div className={styles.chatEmpty}><MessageSquare size={25} /><p>Send a message to everyone in the meeting.</p></div>}
                    {room.messages.map((message) => (
                      <article key={message.id} className={styles.message}>
                        <Avatar name={message.displayName} />
                        <div>
                          <div className={styles.messageByline}><strong>{message.displayName}</strong><time dateTime={message.sentAt}>{new Date(message.sentAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></div>
                          <p>{message.text}</p>
                        </div>
                      </article>
                    ))}
                    <div ref={chatEnd} />
                  </div>
                  <form className={styles.chatForm} onSubmit={sendChat}>
                    <input aria-label="Message everyone" placeholder="Message everyone…" maxLength={1000} value={chatDraft} onChange={(event) => setChatDraft(event.target.value)} />
                    <button className={styles.iconButton} aria-label="Send message" disabled={!chatDraft.trim()}><Send size={18} /></button>
                  </form>
                </>
              )}
            </aside>
          )}
        </div>
      ) : (
        <section className={styles.exit} aria-live="polite">
          <div className={styles.exitIcon}>{status === "connecting" ? <LoaderCircle className={styles.spin} /> : <VideoOff />}</div>
          <h2>{exitMessages[status][0]}</h2>
          <p>{exitMessages[status][1]}</p>
          <div className={styles.exitActions}>
            {room.status === "disconnected" && <button className={styles.primary} onClick={room.reconnect}>Reconnect</button>}
            {room.status === "invalid" && <button className={styles.primary} onClick={() => go(`/join/${encodeURIComponent(meetingId)}`)}>Join meeting</button>}
            <button className={styles.secondary} onClick={() => go("/")}><ArrowLeft size={16} /> Back to dashboard</button>
          </div>
        </section>
      )}

      {connected && <footer className={styles.toolbar} aria-label="Meeting controls">
        <div className={styles.tools}>
          <Tool label={room.microphone ? "Mute" : "Unmute"} onClick={() => void room.toggleDevice("audio")} disabled={room.pendingDevices.audio} off={!room.microphone}>{room.microphone ? <Mic /> : <MicOff />}</Tool>
          <Tool label={room.camera ? "Stop video" : "Start video"} compactLabel="Video" onClick={() => void room.toggleDevice("video")} disabled={room.pendingDevices.video} off={!room.camera}>{room.camera ? <Video /> : <VideoOff />}</Tool>
          <span className={styles.separator} />
          <Tool label="Participants" onClick={(event) => togglePanel("participants", event.currentTarget)} pressed={panel === "participants"}><Users /><span className={styles.count} aria-hidden="true">{people.length}</span></Tool>
          <Tool label="Chat" onClick={(event) => togglePanel("chat", event.currentTarget)} pressed={panel === "chat"}><MessageSquare /></Tool>
          <Tool label="Invite" onClick={openInvite}><Link2 /></Tool>
        </div>
        <button className={styles.leave} onClick={() => setDialog("leave")}><PhoneOff size={17} /><span>Leave</span></button>
      </footer>}

      {dialog === "invite" && <RoomDialog title="Invite to meeting" onClose={() => setDialog(null)}>
        <p>Share this link with the people you want to invite.</p>
        <div className={styles.inviteRow}>
          <input ref={inviteInput} aria-label="Invite link" readOnly value={inviteLink} onFocus={(event) => event.target.select()} />
          <button className={styles.primary} onClick={copyInvite}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied" : "Copy link"}</button>
        </div>
        <p className={styles.inviteId}>Meeting ID {displayId}</p>
      </RoomDialog>}

      {dialog === "leave" && <RoomDialog title="Leave meeting?" onClose={() => setDialog(null)}>
        <p>{isHost ? "Leave the room open for participants, or end the meeting for everyone." : "You can rejoin using the invite link while the room is open."}</p>
        <div className={styles.dialogActions}>
          <button className={isHost ? styles.secondary : styles.danger} onClick={() => go("/")}>Leave meeting</button>
          {isHost && <button className={styles.danger} onClick={() => {
            if (room.command({ type: "end" })) setDialog(null);
          }}>End meeting for all</button>}
        </div>
      </RoomDialog>}

      {dialog && typeof dialog === "object" && <RoomDialog title={`Remove ${dialog.participant.displayName}?`} onClose={() => setDialog(null)}>
        <p>This participant will be disconnected from the meeting.</p>
        <div className={styles.dialogActions}>
          <button className={styles.secondary} onClick={() => setDialog(null)}>Cancel</button>
          <button className={styles.danger} onClick={() => {
            if (room.command({ type: "remove", participantId: dialog.participant.id })) setDialog(null);
          }}>Remove participant</button>
        </div>
      </RoomDialog>}
    </main>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase();
  const total = Array.from(name).reduce((sum, letter) => sum + (letter.codePointAt(0) ?? 0), 0);
  return <span className={styles.avatar} style={avatarColors[total % avatarColors.length]} aria-hidden="true">{initials}</span>;
}

function VideoTile({ participant, stream, local, muted, video }: {
  participant: Participant;
  stream: MediaStream | undefined | null;
  local: boolean;
  muted: boolean;
  video: boolean;
}) {
  const player = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (player.current) player.current.srcObject = stream ?? null;
  }, [stream]);

  return <article className={styles.tile}>
    <video ref={player} autoPlay playsInline muted={local} data-visible={video && Boolean(stream)} data-local={local} />
    {(!video || !stream) && <div className={styles.tilePlaceholder}><Avatar name={participant.displayName} /></div>}
    <div className={styles.tileName} data-muted={muted}>{muted ? <MicOff size={14} aria-label="Muted" /> : <Mic size={14} aria-label="Unmuted" />}<span>{participant.displayName}{local ? " (You)" : ""}</span>{participant.role === "host" && <small>Host</small>}</div>
  </article>;
}

function Tool({ label, compactLabel, onClick, disabled, pressed, off, children }: {
  label: string;
  compactLabel?: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  pressed?: boolean;
  off?: boolean;
  children: ReactNode;
}) {
  return <button className={styles.tool} onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={pressed} aria-controls={pressed ? "room-panel" : undefined} data-off={off} title={label}>
    <span className={styles.toolIcon}>{children}</span>
    <span className={compactLabel ? styles.fullLabel : undefined}>{label}</span>
    {compactLabel && <span className={styles.compactLabel} aria-hidden="true">{compactLabel}</span>}
  </button>;
}

function RoomDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="room-dialog-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className={styles.dialogHeader}><h2 id="room-dialog-title">{title}</h2><button className={styles.iconButton} onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>
    {children}
  </dialog>;
}
