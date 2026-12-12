"use client";

import { ArrowRight, CalendarDays, LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { parseMeetingId } from "@/lib/api";

export type ScheduleFields = {
  title: string;
  description: string;
  scheduledAt: string;
  durationMinutes: number;
};

function toLocalInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function ScheduleForm({ onSubmit, onClose, busy, error }: {
  onSubmit: (fields: ScheduleFields) => void;
  onClose: () => void;
  busy: boolean;
  error: string;
}) {
  const now = new Date();
  const nextHour = new Date(now);
  nextHour.setHours(now.getHours() + 1, 0, 0, 0);
  const [dateError, setDateError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const title = String(fields.get("title")).trim();
    const date = new Date(String(fields.get("when")));
    if (!title || !(date.getTime() > Date.now())) {
      setDateError(title ? "Choose a date and time in the future." : "Enter a meeting title.");
      return;
    }
    setDateError("");
    onSubmit({
      title,
      description: String(fields.get("description")).trim(),
      scheduledAt: date.toISOString(),
      durationMinutes: Number(fields.get("duration")),
    });
  }

  return <form className="meeting-form" onSubmit={submit}>
    <label>Meeting title<input name="title" placeholder="e.g. Team planning" maxLength={100} autoFocus required /></label>
    <label>Description <small>Optional</small><textarea name="description" placeholder="Add an agenda or notes for your meeting" maxLength={1000} rows={3} /></label>
    <div className="form-columns">
      <label>Date and time<input name="when" type="datetime-local" min={toLocalInput(now)} defaultValue={toLocalInput(nextHour)} required /></label>
      <label>Duration<select name="duration" defaultValue="30">
        {[15, 30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
      </select></label>
    </div>
    {(dateError || error) && <p className="form-error" role="alert">{dateError || error}</p>}
    <div className="dialog-actions">
      <button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button className="button primary" disabled={busy}><CalendarDays size={17} /> {busy ? "Scheduling…" : "Schedule meeting"}</button>
    </div>
  </form>;
}

export function JoinForm({ meetingId, initialName, onSubmit, busy, error }: {
  meetingId?: string;
  initialName: string;
  onSubmit: (id: string, name: string) => void;
  busy: boolean;
  error: string;
}) {
  const [inputError, setInputError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const id = meetingId || parseMeetingId(String(fields.get("meeting")));
    const name = String(fields.get("name")).trim();
    if (!id || !name) {
      setInputError(id ? "Enter a display name." : "Enter a 10-digit meeting ID or a Huddle invite link.");
      return;
    }
    setInputError("");
    onSubmit(id, name);
  }

  return <form className="meeting-form" onSubmit={submit}>
    {!meetingId && <label>Meeting ID or invite link<input name="meeting" autoFocus placeholder="Enter an ID or paste a link" maxLength={250} required /></label>}
    <label>Display name<input name="name" autoFocus={!!meetingId} autoComplete="name" placeholder="Your name" defaultValue={initialName} maxLength={60} required /></label>
    {meetingId && <p className="form-hint">Your microphone and camera start off.</p>}
    {(inputError || error) && <p className="form-error" role="alert">{inputError || error}</p>}
    <div className="dialog-actions">
      <button className={`button primary${meetingId ? " full-button" : ""}`} disabled={busy}>
        {!meetingId && <LogIn size={17} />} {busy ? "Joining…" : "Join meeting"} {meetingId && <ArrowRight size={17} />}
      </button>
    </div>
  </form>;
}
