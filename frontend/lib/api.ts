export type Meeting = {
  id: string;
  title: string;
  description: string;
  scheduledAt: string | null;
  durationMinutes: number;
  status: "scheduled" | "active" | "ended";
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  invitePath: string;
  hostToken?: string;
};

export type MeetingLists = { upcoming: Meeting[]; recent: Meeting[] };
export type CreatedMeeting = { meeting: Meeting; hostToken: string };
export type JoinResponse = {
  meeting: Meeting;
  participant: { id: string; displayName: string; role: "host" | "guest"; muted: boolean; video: boolean };
  participantToken: string;
};

export const defaultDisplayName = "Alex Morgan";

function workspaceKey() {
  const saved = localStorage.getItem("huddle-workspace-key");
  if (saved) return saved;

  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem("huddle-workspace-key", key);
  return key;
}

export async function api<T>(route: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (route === "/api/meetings") headers.set("X-Workspace-Key", workspaceKey());

  let response: Response;
  try {
    response = await fetch(route, { ...options, headers, cache: "no-store" });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error("Couldn’t reach the meeting service. Check your connection and try again.");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail;
    const message = Array.isArray(detail) ? detail[0]?.msg : detail;
    if (typeof message === "string") throw new Error(message.replace(/^Value error, /, ""));
    throw new Error("The meeting service is unavailable. Please try again.");
  }
  return data as T;
}

export function retainedName() {
  return sessionStorage.getItem("huddle-room-name") || defaultDisplayName;
}

export async function enterMeeting(id: string, displayName: string, hostToken?: string) {
  const joined = await api<JoinResponse>(`/api/meetings/${id}/join`, {
    method: "POST",
    body: JSON.stringify({ displayName, hostToken }),
  });
  sessionStorage.setItem("huddle-room-name", displayName);
  sessionStorage.setItem(`huddle-room-session:${id}`, JSON.stringify(joined));
  return `/rooms/${id}`;
}

export function parseMeetingId(input: string) {
  const value = input.trim();
  if (/^[\d\s-]+$/.test(value)) {
    const id = value.replace(/[\s-]/g, "");
    return /^\d{10}$/.test(id) ? id : null;
  }
  try {
    const url = new URL(value, window.location.origin);
    return url.pathname.match(/^\/(?:join|rooms)\/(\d{10})\/?$/)?.[1] || null;
  } catch {
    return null;
  }
}

export function formattedId(id: string) {
  return `${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}`;
}

export function makeInviteUrl(meeting: Pick<Meeting, "invitePath">) {
  return new URL(meeting.invitePath, window.location.origin).href;
}

export async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const field = document.createElement("textarea");
  field.value = text;
  field.style.position = "fixed";
  field.style.opacity = "0";
  (document.querySelector("dialog[open]") || document.body).append(field);
  field.select();
  try {
    if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
  } finally {
    field.remove();
  }
}
