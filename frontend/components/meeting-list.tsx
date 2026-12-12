"use client";

import { CalendarDays, ChevronRight, Clock3, Link2, Video } from "lucide-react";
import Link from "next/link";
import { formattedId, type Meeting, type MeetingLists } from "@/lib/api";

export type MeetingView = "upcoming" | "recent";

type ListProps = {
  view: MeetingView;
  lists: MeetingLists | null;
  loadError: string;
  preview?: boolean;
  busy: boolean;
  onDetails: (meeting: Meeting) => void;
  onStart: (meeting: Meeting) => void;
  onCopy: (meeting: Meeting) => void;
};

export function meetingDate(meeting: Meeting) {
  return new Date(meeting.startedAt || meeting.scheduledAt || meeting.createdAt);
}

export function meetingTime(meeting: Meeting) {
  return meetingDate(meeting).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function MeetingInfo({ meeting, upcoming }: { meeting: Meeting; upcoming: boolean }) {
  const date = meetingDate(meeting);
  const day = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <div className="meeting-meta">
      {upcoming ? (
        <time dateTime={date.toISOString()}><span className="sr-only">{day}, </span>{meetingTime(meeting)}</time>
      ) : (
        <time dateTime={date.toISOString()}>{day}</time>
      )}
      <span aria-hidden="true">·</span>
      {meeting.status === "active" ? (
        <span className="live-label">In progress</span>
      ) : (
        <span>{upcoming ? `${meeting.durationMinutes} min` : `ID ${formattedId(meeting.id)}`}</span>
      )}
    </div>
  );
}

export function MeetingList({
  view, lists, loadError, preview, onDetails, onCopy, onStart, busy,
}: ListProps) {
  const upcoming = view === "upcoming";
  const title = upcoming ? "Upcoming meetings" : "Recent meetings";
  const url = upcoming ? "/meetings" : "/meetings?view=recent";
  const meetings = lists?.[view];
  const visibleMeetings = preview ? meetings?.slice(0, 3) : meetings;

  return (
    <section className="meeting-panel" aria-label={title}>
      {preview ? (
        <div className="panel-header">
          <h2>{title}</h2>
          <Link href={url} aria-label={`View all ${title.toLowerCase()}`}>
            View all <ChevronRight size={16} />
          </Link>
        </div>
      ) : (
        <nav className="meeting-tabs" aria-label="Meeting history">
          <Link href="/meetings" aria-current={upcoming ? "page" : undefined}>Upcoming</Link>
          <Link href="/meetings?view=recent" aria-current={!upcoming ? "page" : undefined}>Recent</Link>
        </nav>
      )}

      {!meetings && <p className="empty-list">{loadError ? "Meetings unavailable" : "Loading meetings…"}</p>}
      {meetings?.length === 0 && (
        <div className="empty-list">
          {upcoming ? <CalendarDays /> : <Clock3 />}
          <p>{upcoming ? "No upcoming meetings" : "No recent meetings"}</p>
        </div>
      )}

      <ul className="meeting-list">
        {visibleMeetings?.map((meeting) => {
          const date = meetingDate(meeting);
          return (
            <li className="meeting-row" key={meeting.id}>
              {upcoming ? (
                <div className="calendar-date" aria-hidden="true">
                  <span>{date.toLocaleDateString(undefined, { month: "short" })}</span>
                  <strong>{date.getDate()}</strong>
                </div>
              ) : (
                <span className="video-icon"><Video size={21} /></span>
              )}
              <div className="meeting-summary">
                <button className="meeting-title" onClick={() => onDetails(meeting)}>
                  {meeting.title}
                </button>
                <MeetingInfo meeting={meeting} upcoming={upcoming} />
              </div>
              {upcoming ? (
                <div className="row-actions">
                  <button
                    className="icon-button"
                    onClick={() => onCopy(meeting)}
                    aria-label={`Copy invite for ${meeting.title}`}
                    title="Copy invite link"
                  >
                    <Link2 size={19} />
                  </button>
                  <button
                    className="button start-button"
                    onClick={() => onStart(meeting)}
                    disabled={busy}
                    aria-label={`Start ${meeting.title}`}
                  >
                    Start
                  </button>
                </div>
              ) : (
                <ChevronRight className="row-chevron" size={19} aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
