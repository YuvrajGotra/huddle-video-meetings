"use client";

import {
  Activity, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown, ChevronRight,
  Clock3, Headphones, House, Link2, LogIn, Plus, Settings2, UserRound, UsersRound, Video, X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Brand } from "@/components/brand";
import { Dialog } from "@/components/dialog";
import { JoinForm, ScheduleForm, type ScheduleFields } from "@/components/meeting-forms";
import { MeetingList, meetingDate, meetingTime } from "@/components/meeting-list";
import {
  api, copyText, defaultDisplayName, enterMeeting, formattedId, makeInviteUrl, retainedName,
  type CreatedMeeting, type Meeting, type MeetingLists,
} from "@/lib/api";

type Overlay = "join" | "schedule" | "details" | "scheduled" | "profile" | "settings";
type Toast = { text: string; error?: boolean };

const quickActions = [
  { id: "new", title: "New meeting", description: "Start an instant video call", icon: Video, color: "blue" },
  { id: "join", title: "Join meeting", description: "Use a meeting ID or invite link", icon: LogIn, color: "violet" },
  { id: "schedule", title: "Schedule meeting", description: "Plan a meeting for later", icon: CalendarDays, color: "teal" },
] as const;

function HeroArtwork() {
  return <div className="hero-artwork" aria-hidden="true">
    <div className="art-grid" />
    <i className="orbit orbit-one" /><i className="orbit orbit-two" /><i className="orbit orbit-three" />
    <span className="orbit-point orbit-point-top" /><span className="orbit-point orbit-point-bottom" />
    <span className="art-camera-shadow" /><span className="art-camera"><Video size={57} strokeWidth={1.65} /></span>
    <span className="art-presence"><UsersRound size={18} /><i /></span>
    <span className="art-sound"><Activity size={23} strokeWidth={1.7} /></span>
  </div>;
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((word) => word.charAt(0)).join("").toUpperCase();
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function Dashboard({ meetingsPage = false }: { meetingsPage?: boolean }) {
  const router = useRouter();
  const [lists, setLists] = useState<MeetingLists | null>(null);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState(defaultDisplayName);
  const [today, setToday] = useState("");
  const [timezone, setTimezone] = useState("");
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [selected, setSelected] = useState<Meeting | null>(null);
  const [activeTab, setActiveTab] = useState<"upcoming" | "recent">("upcoming");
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
    setToday(new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }));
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

  const nextMeeting = lists?.upcoming[0];
  const pageName = meetingsPage ? "Meetings" : "Home";
  const listProps = { onDetails: showDetails, onStart: startScheduledMeeting, onCopy: copyInvite, busy };
  const close = () => setOverlay(null);

  return <div className="workspace">
    <aside className="sidebar">
      <Brand />
      <div className="sidebar-content">
        <p className="nav-label">Workspace</p>
        <nav className="side-nav" aria-label="Workspace">
          <Link className="nav-item" href="/" aria-label="Home" aria-current={!meetingsPage ? "page" : undefined}><House size={19} /> <span>Home</span></Link>
          <Link className="nav-item" href="/meetings" aria-label="Meetings" aria-current={meetingsPage ? "page" : undefined}><CalendarDays size={19} /> <span>Meetings</span></Link>
        </nav>
      </div>
      <div className="sidebar-footer">
        <button className="nav-item" aria-label="Settings" onClick={() => open("settings")}><Settings2 size={19} /> <span>Settings</span></button>
        <div className="workspace-identity"><span className="workspace-identity-mark"><Video size={16} /></span><span><strong>Personal workspace</strong><small><i className={loadError ? "offline" : ""} /> {loadError ? "Disconnected" : lists ? "Connected" : "Connecting…"}</small></span></div>
      </div>
    </aside>

    <div className="workspace-content">
      <header className="topbar">
        <div className="mobile-brand"><Brand /></div>
        <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={15} /><strong>{pageName}</strong></div>
        <nav className="mobile-nav" aria-label="Workspace"><Link href="/" aria-current={!meetingsPage ? "page" : undefined}>Home</Link><Link href="/meetings" aria-current={meetingsPage ? "page" : undefined}>Meetings</Link></nav>
        <div className="topbar-actions">
          <button className="icon-button header-settings" onClick={() => open("settings")} title="Settings" aria-label="Settings"><Settings2 size={19} /></button>
          <span className="header-divider" />
          <button className="profile-button" onClick={() => open("profile")} aria-label="Profile settings"><span className="avatar">{initials(name)}</span><span className="profile-name">{name}</span><ChevronDown className="profile-chevron" size={14} /></button>
        </div>
      </header>

      <main className="dashboard">
        <div className="page-heading">
          {meetingsPage ? <h1>Meetings</h1> : <p className="page-title">Home</p>}
          {meetingsPage ? <button className="button primary" onClick={() => open("schedule")}><Plus size={17} /> Schedule meeting</button> : <div className="today"><CalendarDays size={16} />{today}</div>}
        </div>

        {!meetingsPage && <>
          <section className="hero">
            <HeroArtwork />
            <div className="hero-copy">
              <p className="hero-kicker"><span /> Your video workspace</p>
              <h1>Welcome back, {name.split(/\s+/)[0]}.</h1>
              <p className="hero-subtitle">{nextMeeting ? <>Next up: <strong>{nextMeeting.title}</strong> <span className="hero-separator">·</span> {meetingDate(nextMeeting).toLocaleDateString(undefined, { month: "short", day: "numeric" })} at {meetingTime(nextMeeting)}.</> : "Start, join, or plan a video meeting."}</p>
              <Link href="/meetings" className="hero-link">View schedule <ArrowRight size={16} /></Link>
            </div>
          </section>
          <section className="quick-section" aria-labelledby="quick-heading">
            <h2 id="quick-heading" className="section-heading">Quick actions</h2>
            <div className="quick-grid">
              {quickActions.map(({ id, title, description, icon: Icon, color }) => <button className="quick-card" key={id} onClick={() => id === "new" ? startInstantMeeting() : open(id)} disabled={id === "new" && busy}>
                <span className={`quick-icon ${color}`}><Icon size={23} strokeWidth={1.9} /></span>
                <span className="quick-text"><strong>{id === "new" && busy && !overlay ? "Starting…" : title}</strong><small>{description}</small></span>
                <ArrowUpRight className="quick-arrow" size={17} />
              </button>)}
            </div>
          </section>
        </>}

        {loadError && <div className="load-error" role="alert"><span>{loadError}</span><button className="button secondary" onClick={() => void loadMeetings()}>Retry</button></div>}

        {meetingsPage ? <section className="panel all-meetings" aria-label="Meeting schedule">
          <div className="meeting-tabs" aria-label="Filter meetings">
            <button aria-pressed={activeTab === "upcoming"} onClick={() => setActiveTab("upcoming")}>Upcoming {lists && <span>{lists.upcoming.length}</span>}</button>
            <button aria-pressed={activeTab === "recent"} onClick={() => setActiveTab("recent")}>Recent {lists && <span>{lists.recent.length}</span>}</button>
          </div>
          {lists ? <MeetingList meetings={lists[activeTab]} upcoming={activeTab === "upcoming"} {...listProps} /> : <p className="loading-list">{loadError ? "Meeting schedule unavailable" : "Loading meetings…"}</p>}
        </section> : <div className="meeting-panels">
          <section className="panel" aria-labelledby="upcoming-heading">
            <div className="panel-heading"><span className="panel-icon calendar"><CalendarDays size={17} /></span><h2 id="upcoming-heading">Upcoming meetings</h2>{lists && <span className="count">{lists.upcoming.length}</span>}</div>
            {lists ? <MeetingList meetings={lists.upcoming.slice(0, 3)} upcoming {...listProps} /> : <p className="loading-list">{loadError ? "Upcoming meetings unavailable" : "Loading upcoming meetings…"}</p>}
            {lists && lists.upcoming.length > 3 && <Link className="panel-more" href="/meetings">View all upcoming meetings <ArrowRight size={15} /></Link>}
          </section>
          <section className="panel" aria-labelledby="recent-heading">
            <div className="panel-heading"><span className="panel-icon history"><Clock3 size={17} /></span><h2 id="recent-heading">Recent meetings</h2></div>
            {lists ? <MeetingList meetings={lists.recent.slice(0, 3)} upcoming={false} {...listProps} /> : <p className="loading-list">{loadError ? "Recent meetings unavailable" : "Loading recent meetings…"}</p>}
          </section>
        </div>}

        {timezone && <p className="timezone-note"><Clock3 size={14} /> Time zone: {timezone}</p>}
      </main>
    </div>

    {overlay === "join" && <Dialog title="Join a meeting" description="Enter a meeting ID or paste your invitation link." icon={<LogIn size={22} />} onClose={close} busy={busy}>
      <JoinForm initialName={name} onSubmit={joinMeeting} busy={busy} error={formError} />
    </Dialog>}
    {overlay === "schedule" && <Dialog title="Schedule a meeting" description="Choose when to meet. We’ll create a link you can share." icon={<CalendarDays size={22} />} onClose={close} busy={busy}>
      <ScheduleForm onSubmit={scheduleMeeting} onClose={close} busy={busy} error={formError} />
    </Dialog>}
    {(overlay === "scheduled" || overlay === "details") && selected && <Dialog
      title={overlay === "scheduled" ? "Meeting scheduled" : selected.title}
      description={overlay === "scheduled" ? selected.title : selected.description}
      icon={overlay === "scheduled" ? <Check size={23} /> : <CalendarDays size={22} />}
      onClose={close} busy={busy}
    >
      <div className="meeting-form details-form">
        <div className="detail-time"><Clock3 size={17} />{meetingDate(selected).toLocaleDateString(undefined, { month: "short", day: "numeric" })} at {meetingTime(selected)} <span className="meta-dot" /> {selected.durationMinutes} min</div>
        <div className="detail-time"><Video size={17} /> Meeting ID <strong>{formattedId(selected.id)}</strong></div>
        {selected.status !== "ended" && <label>Invite link<span className="copy-field"><input value={makeInviteUrl(selected)} readOnly onFocus={(event) => event.target.select()} /><button className="button secondary" onClick={() => void copyInvite(selected)} aria-label="Copy invite link"><Link2 size={17} /> Copy</button></span></label>}
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <div className="dialog-actions">
          {overlay === "details" && selected.status !== "ended" && <button className="button primary" onClick={() => startScheduledMeeting(selected)} disabled={busy}>{busy ? "Opening…" : selected.hostToken ? "Start meeting" : "Join meeting"}</button>}
          <button className={`button ${overlay === "scheduled" ? "primary" : "secondary"}`} onClick={close} disabled={busy}>Done</button>
        </div>
      </div>
    </Dialog>}
    {overlay === "profile" && <Dialog title="Your profile" description="This name appears when you host or join a meeting." icon={<UserRound size={22} />} onClose={close}>
      <form className="meeting-form" onSubmit={saveProfile}>
        <label>Display name<input name="name" autoFocus defaultValue={name} maxLength={60} required /></label>
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <div className="dialog-actions"><button className="button primary">Save changes</button></div>
      </form>
    </Dialog>}
    {overlay === "settings" && <Dialog title="Meeting settings" description="Manage your devices in the meeting room." icon={<Settings2 size={22} />} onClose={close}>
      <div className="settings-info"><Headphones size={21} /><div><strong>Microphone and camera</strong><p>Both start off when you enter. Your browser asks for permission the first time you turn a device on.</p></div></div>
      <div className="settings-info"><Clock3 size={21} /><div><strong>Time zone</strong><p>{timezone || "Your device’s local time"}</p></div></div>
      <div className="dialog-actions"><button className="button primary" onClick={close}>Done</button></div>
    </Dialog>}
    {toast && <div className={`toast${toast.error ? " toast-error" : ""}`} role={toast.error ? "alert" : "status"}>{toast.error ? <Activity size={18} /> : <Check size={18} />} {toast.text}<button className="icon-button" aria-label="Dismiss message" onClick={() => setToast(null)}><X size={16} /></button></div>}
  </div>;
}
