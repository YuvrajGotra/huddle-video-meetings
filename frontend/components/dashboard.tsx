"use client";

import {
  CalendarDays, Check, ChevronDown, CircleAlert, Clock3, Headphones, House,
  Link2, LogIn, Plus, Settings, UserRound, Video, X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Brand } from "@/components/brand";
import { Dialog } from "@/components/dialog";
import { JoinForm, ScheduleForm, type ScheduleFields } from "@/components/meeting-forms";
import { HomeBanner } from "@/components/home-banner";
import { MeetingList, meetingDate, meetingTime, type MeetingView } from "@/components/meeting-list";
import {
  api, copyText, defaultDisplayName, enterMeeting, formattedId, makeInviteUrl, retainedName,
  type CreatedMeeting, type Meeting, type MeetingLists,
} from "@/lib/api";

type Overlay = "join" | "schedule" | "details" | "scheduled" | "profile" | "settings";
type Toast = { text: string; error?: boolean };

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function Dashboard({ view }: { view?: MeetingView }) {
  const router = useRouter();
  const [lists, setLists] = useState<MeetingLists | null>(null);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState(defaultDisplayName);
  const [timezone, setTimezone] = useState("");
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [selected, setSelected] = useState<Meeting | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);

  async function loadMeetings(signal?: AbortSignal) {
    setLoadError("");
    try {
      const result = await api<MeetingLists>("/api/meetings", { signal });
      setLists(result);
    } catch (error) {
      if (!signal?.aborted) setLoadError(errorMessage(error));
    }
  }

  useEffect(() => {
    setName(retainedName());
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll("_", " "));
    const controller = new AbortController();
    void loadMeetings(controller.signal);
    const refreshOnReturn = () => {
      if (document.visibilityState === "visible") void loadMeetings(controller.signal);
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function open(next: Overlay) {
    setFormError("");
    setToast(null);
    setOverlay(next);
  }

  async function runMeetingAction(action: () => Promise<void>) {
    if (busy) return;
    setFormError("");
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (overlay) setFormError(errorMessage(error));
      else setToast({ text: errorMessage(error), error: true });
      setBusy(false);
    }
  }

  function startInstantMeeting() {
    void runMeetingAction(async () => {
      const { meeting, hostToken } = await api<CreatedMeeting>("/api/meetings", { method: "POST", body: "{}" });
      router.push(await enterMeeting(meeting.id, name, hostToken));
    });
  }

  function startScheduledMeeting(meeting: Meeting) {
    void runMeetingAction(async () => {
      router.push(await enterMeeting(meeting.id, name, meeting.hostToken));
    });
  }

  function joinMeeting(id: string, displayName: string) {
    void runMeetingAction(async () => {
      router.push(await enterMeeting(id, displayName));
    });
  }

  function scheduleMeeting(fields: ScheduleFields) {
    void runMeetingAction(async () => {
      const { meeting, hostToken } = await api<CreatedMeeting>("/api/meetings", { method: "POST", body: JSON.stringify(fields) });
      setSelected({ ...meeting, hostToken });
      setBusy(false);
      open("scheduled");
      void loadMeetings();
    });
  }

  function showDetails(meeting: Meeting) {
    setSelected(meeting);
    open("details");
  }

  async function copyInvite(meeting: Meeting) {
    try {
      await copyText(makeInviteUrl(meeting));
      setFormError("");
      setToast({ text: "Invite link copied" });
    } catch {
      setSelected(meeting);
      open("details");
      setFormError("Select the invite link to copy it manually.");
    }
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = String(new FormData(event.currentTarget).get("name")).trim();
    if (!displayName) {
      setFormError("Enter a display name.");
      return;
    }
    sessionStorage.setItem("huddle-room-name", displayName);
    setName(displayName);
    setOverlay(null);
    setToast({ text: "Display name updated" });
  }

  const close = () => setOverlay(null);
  const status = loadError ? "Disconnected" : lists ? "Connected" : "Connecting…";
  const listProps = {
    lists,
    loadError,
    busy,
    onDetails: showDetails,
    onStart: startScheduledMeeting,
    onCopy: copyInvite,
  };
  const copied = toast?.text === "Invite link copied";

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <nav className="main-nav" aria-label="Workspace">
            <Link href="/" aria-current={!view ? "page" : undefined}>
              <House size={19} /> Home
            </Link>
            <Link href="/meetings" aria-current={view ? "page" : undefined}>
              <CalendarDays size={19} /> Meetings
            </Link>
          </nav>
          <div className="account">
            <button className="icon-button" onClick={() => open("settings")} title="Settings" aria-label="Settings">
              <Settings size={21} />
            </button>
            <button className="profile-button" onClick={() => open("profile")} aria-label="Profile settings">
              <span className="avatar" title={status} data-status={status}>
                {initials(name)}
                <span className="sr-only">{status}</span>
              </span>
              <span className="profile-name">{name}</span>
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard">
        {view ? (
          <div className="page-heading">
            <h1>Meetings</h1>
            <button className="button primary" onClick={() => open("schedule")}>
              <Plus size={18} /> Schedule meeting
            </button>
          </div>
        ) : (
          <HomeBanner
            name={name}
            starting={busy && !overlay}
            onStart={startInstantMeeting}
            onJoin={() => open("join")}
            onSchedule={() => open("schedule")}
          />
        )}

        {loadError && (
          <div className="load-error" role="alert">
            <span>{loadError}</span>
            <button className="button secondary" onClick={() => void loadMeetings()}>Retry</button>
          </div>
        )}

        {view ? (
          <MeetingList view={view} {...listProps} />
        ) : (
          <div className="meeting-panels">
            <MeetingList preview view="upcoming" {...listProps} />
            <MeetingList preview view="recent" {...listProps} />
          </div>
        )}
      </main>

      {overlay === "join" && (
        <Dialog title="Join a meeting" icon={<LogIn />} onClose={close} busy={busy}>
          <JoinForm initialName={name} onSubmit={joinMeeting} busy={busy} error={formError} />
        </Dialog>
      )}
      {overlay === "schedule" && (
        <Dialog title="Schedule a meeting" icon={<CalendarDays />} onClose={close} busy={busy}>
          <ScheduleForm onSubmit={scheduleMeeting} onClose={close} busy={busy} error={formError} />
        </Dialog>
      )}
      {(overlay === "scheduled" || overlay === "details") && selected && (
        <Dialog
          title={overlay === "scheduled" ? "Meeting scheduled" : selected.title}
          description={overlay === "scheduled" ? selected.title : selected.description}
          icon={overlay === "scheduled" ? <Check /> : <CalendarDays />}
          onClose={close}
          busy={busy}
        >
          <div className="meeting-form">
            <p className="detail-time">
              <Clock3 size={18} />
              {meetingDate(selected).toLocaleDateString(undefined, { month: "short", day: "numeric" })} at {meetingTime(selected)}
              <span>·</span> {selected.durationMinutes} min
            </p>
            <p className="detail-time">
              <Video size={18} /> Meeting ID <strong>{formattedId(selected.id)}</strong>
            </p>
            {selected.status !== "ended" && (
              <div>
                <label htmlFor="invite-link">Invite link</label>
                <div className="copy-field">
                  <input id="invite-link" value={makeInviteUrl(selected)} readOnly onFocus={(event) => event.target.select()} />
                  <button className="button secondary" onClick={() => void copyInvite(selected)} aria-label="Copy invite link">
                    {copied ? <Check size={17} /> : <Link2 size={17} />}
                    <span role="status">{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>
            )}
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <div className="dialog-actions">
              <button className="button secondary" onClick={close} disabled={busy}>Done</button>
              {overlay === "details" && selected.status !== "ended" && (
                <button className="button primary" onClick={() => startScheduledMeeting(selected)} disabled={busy}>
                  {busy ? "Opening…" : selected.hostToken ? "Start meeting" : "Join meeting"}
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
      {overlay === "profile" && (
        <Dialog title="Your profile" description="This name appears when you host or join a meeting." icon={<UserRound />} onClose={close}>
          <form className="meeting-form" onSubmit={saveProfile}>
            <label>Display name<input name="name" autoFocus defaultValue={name} maxLength={60} required /></label>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <div className="dialog-actions"><button className="button primary">Save changes</button></div>
          </form>
        </Dialog>
      )}
      {overlay === "settings" && (
        <Dialog title="Meeting settings" icon={<Settings />} onClose={close}>
          <div className="settings-info">
            <Headphones size={21} />
            <div>
              <strong>Microphone and camera</strong>
              <p>Both start off. Your browser asks for permission the first time you turn a device on.</p>
            </div>
          </div>
          <div className="settings-info">
            <Clock3 size={21} />
            <div><strong>Time zone</strong><p>{timezone || "Your device’s local time"}</p></div>
          </div>
          <div className="dialog-actions"><button className="button primary" onClick={close}>Done</button></div>
        </Dialog>
      )}
      {toast && !overlay && (
        <div className="toast" role={toast.error ? "alert" : "status"}>
          {toast.error ? <CircleAlert size={18} /> : <Check size={18} />}
          {toast.text}
          <button className="icon-button" aria-label="Dismiss message" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
    </>
  );
}
