import type { JoinResponse } from "./api";

export type Participant = JoinResponse["participant"];

export type ChatMessage = {
  id: string;
  participantId: string;
  displayName: string;
  text: string;
  sentAt: string;
};

type Signal =
  | { description: RTCSessionDescriptionInit }
  | { candidate: RTCIceCandidateInit };

export type RoomEvent =
  | { type: "joined"; self: Participant; participants: Participant[]; messages: ChatMessage[] }
  | { type: "participant-joined" | "participant-updated"; participant: Participant }
  | { type: "participant-left"; participantId: string }
  | { type: "signal"; from: string; data: Signal }
  | { type: "chat"; message: ChatMessage }
  | { type: "force-mute" | "removed" | "ended" }
  | { type: "error"; message: string };

export type RoomCommand =
  | { type: "join"; participantToken: string }
  | { type: "signal"; to: string; data: Signal }
  | { type: "media"; muted: boolean; video: boolean }
  | { type: "chat"; text: string }
  | { type: "mute-all" | "end" }
  | { type: "remove"; participantId: string };

type MediaKind = "audio" | "video";
type LocalTracks = Record<MediaKind, MediaStreamTrack | null>;
type Peer = {
  connection: RTCPeerConnection;
  stream: MediaStream;
  senders: Partial<Record<MediaKind, RTCRtpSender>>;
  pendingCandidates: RTCIceCandidateInit[];
  receiving: Promise<void>;
};

export function websocketUrl(meetingId: string) {
  const url = new URL(process.env.NEXT_PUBLIC_WS_ORIGIN || window.location.origin);
  if (url.protocol === "http:" || url.protocol === "https:") {
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  }
  url.pathname = `/ws/meetings/${encodeURIComponent(meetingId)}`;
  url.search = "";
  url.hash = "";
  return url.href;
}

function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
  const urls = process.env.NEXT_PUBLIC_TURN_URL;
  const username = process.env.NEXT_PUBLIC_TURN_USERNAME;
  const credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;
  if (urls && username && credential) servers.push({ urls, username, credential });
  return servers;
}

const mediaKinds: MediaKind[] = ["audio", "video"];

export class PeerMedia {
  private readonly peers = new Map<string, Peer>();
  private readonly tracks: LocalTracks = { audio: null, video: null };

  constructor(
    private readonly send: (command: RoomCommand) => void,
    private readonly onStream: (participantId: string, stream: MediaStream | null) => void,
    private readonly onError: (message: string) => void,
  ) {}

  async call(participantId: string) {
    try {
      const peer = this.createPeer(participantId);
      for (const kind of mediaKinds) {
        const transceiver = peer.connection.addTransceiver(kind, { direction: "sendrecv" });
        peer.senders[kind] = transceiver.sender;
      }
      await this.attachTracks(peer);
      await peer.connection.setLocalDescription(await peer.connection.createOffer());
      this.sendDescription(participantId, peer);
    } catch (error) {
      this.reportError(participantId, error);
    }
  }

  receive(participantId: string, signal: Signal) {
    try {
      let peer = this.peers.get(participantId);
      if (peer && "description" in signal && signal.description.type === "offer" && peer.connection.remoteDescription) {
        // A reconnected participant keeps their ID but sends a fresh offer.
        this.remove(participantId);
        peer = undefined;
      }
      const target = peer ?? this.createPeer(participantId);
      target.receiving = target.receiving
        .then(() => this.applySignal(participantId, target, signal))
        .catch((error: unknown) => this.reportError(participantId, error));
    } catch (error) {
      this.reportError(participantId, error);
    }
  }

  async replace(kind: MediaKind, track: MediaStreamTrack | null) {
    const previousTrack = this.tracks[kind];
    this.tracks[kind] = track;
    try {
      await Promise.all(Array.from(this.peers.values(), (peer) => this.attachTrack(peer, kind)));
    } catch (error) {
      this.tracks[kind] = previousTrack;
      await Promise.allSettled(Array.from(this.peers.values(), (peer) => this.attachTrack(peer, kind)));
      throw error;
    }
  }

  remove(participantId: string) {
    const peer = this.peers.get(participantId);
    if (!peer) return;
    this.peers.delete(participantId);
    peer.connection.close();
    this.onStream(participantId, null);
  }

  close() {
    for (const participantId of this.peers.keys()) this.remove(participantId);
  }

  private createPeer(participantId: string) {
    const connection = new RTCPeerConnection({ iceServers: iceServers() });
    const peer: Peer = {
      connection,
      stream: new MediaStream(),
      senders: {},
      pendingCandidates: [],
      receiving: Promise.resolve(),
    };
    this.peers.set(participantId, peer);

    connection.onicecandidate = ({ candidate }) => {
      if (candidate && this.peers.get(participantId) === peer) {
        this.send({ type: "signal", to: participantId, data: { candidate: candidate.toJSON() } });
      }
    };
    connection.ontrack = ({ track }) => {
      peer.stream.addTrack(track);
      if (this.peers.get(participantId) === peer) this.onStream(participantId, peer.stream);
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === "failed" && this.peers.get(participantId) === peer) {
        this.onError("Audio or video could not connect to a participant. Try rejoining the room.");
      }
    };
    return peer;
  }

  private async applySignal(participantId: string, peer: Peer, signal: Signal) {
    const { connection, pendingCandidates } = peer;
    if (connection.signalingState === "closed") return;

    if ("candidate" in signal) {
      if (connection.remoteDescription) await connection.addIceCandidate(signal.candidate);
      else pendingCandidates.push(signal.candidate);
      return;
    }

    await connection.setRemoteDescription(signal.description);
    await Promise.all(pendingCandidates.splice(0).map((candidate) => connection.addIceCandidate(candidate)));
    if (signal.description.type !== "offer") return;

    // The offerer always negotiates audio and video, so enabling devices later just swaps tracks.
    for (const transceiver of connection.getTransceivers()) {
      const kind = transceiver.receiver.track.kind;
      if (kind !== "audio" && kind !== "video") continue;
      transceiver.direction = "sendrecv";
      peer.senders[kind] = transceiver.sender;
    }
    await this.attachTracks(peer);
    await connection.setLocalDescription(await connection.createAnswer());
    this.sendDescription(participantId, peer);
  }

  private async attachTrack(peer: Peer, kind: MediaKind) {
    if (peer.connection.signalingState === "closed") return;
    await peer.senders[kind]?.replaceTrack(this.tracks[kind]);
  }

  private attachTracks(peer: Peer) {
    return Promise.all(mediaKinds.map((kind) => this.attachTrack(peer, kind)));
  }

  private sendDescription(participantId: string, peer: Peer) {
    if (peer.connection.localDescription && this.peers.get(participantId) === peer) {
      this.send({ type: "signal", to: participantId, data: { description: peer.connection.localDescription.toJSON() } });
    }
  }

  private reportError(participantId: string, error: unknown) {
    if (error instanceof DOMException && error.name === "InvalidStateError" && !this.peers.has(participantId)) return;
    console.warn("Huddle media connection error", error);
    this.onError("Audio or video could not connect to a participant. Try rejoining the room.");
  }
}
