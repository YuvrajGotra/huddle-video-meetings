"use client";

import { ArrowUpRight, CalendarDays, Clock3, Link2, Play, Video } from "lucide-react";
import { formattedId, type Meeting } from "@/lib/api";

export function meetingDate(meeting: Meeting) {
  return new Date(meeting.scheduledAt || meeting.startedAt || meeting.createdAt);
}

export function meetingTime(meeting: Meeting) {
  return meetingDate(meeting).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function MeetingList({ meetings, upcoming, onDetails, onStart, onCopy, busy }: {
  meetings: Meeting[];
  upcoming: boolean;
  onDetails: (meeting: Meeting) => void;
  onStart: (meeting: Meeting) => void;
  onCopy: (meeting: Meeting) => void;
  busy: boolean;
}) {
  if (!meetings.length) {
    return <div className="list-empty">
      <span>{upcoming ? <CalendarDays size={21} /> : <Clock3 size={21} />}</span>
      <p>{upcoming ? "No upcoming meetings" : "No recent meetings"}</p>
      <small>{upcoming ? "Scheduled meetings will appear here." : "Meetings you host or attend will appear here."}</small>
    </div>;
  }

  return <ul className="meeting-list">{meetings.map((meeting) => {
    const date = meetingDate(meeting);
    return <li className="meeting-row" key={meeting.id}>
      {upcoming ? <div className="calendar-stamp" aria-hidden="true">
        <span>{date.toLocaleDateString(undefined, { month: "short" })}</span>
        <strong>{date.getDate()}</strong>
      </div> : <span className="history-stamp" aria-hidden="true"><Video size={19} /></span>}
      <div className="meeting-summary">
        <button className="meeting-title" onClick={() => onDetails(meeting)}>{meeting.title}</button>
        <div className="meeting-meta">
          {upcoming ? <><Clock3 size={12} /> {meetingTime(meeting)} <span className="meta-dot" /> {meeting.durationMinutes} min</> :
            <>{date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}<span className="meta-dot" /> {meeting.status === "active" ? "In progress" : `ID ${formattedId(meeting.id)}`}</>}
        </div>
      </div>
      <div className="meeting-actions">
        {upcoming ? <>
          <button className="icon-button meeting-link" onClick={() => onCopy(meeting)} aria-label={`Copy invite for ${meeting.title}`} title="Copy invite link"><Link2 size={17} /></button>
          <button className="button start-button" onClick={() => onStart(meeting)} disabled={busy} aria-label={`Start ${meeting.title}`}><Play size={13} /> Start</button>
        </> : <button className="icon-button meeting-link" onClick={() => onDetails(meeting)} aria-label={`View ${meeting.title}`} title="Meeting details"><ArrowUpRight size={17} /></button>}
      </div>
    </li>;
  })}</ul>;
}
