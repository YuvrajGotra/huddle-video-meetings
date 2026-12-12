"use client";

import { ArrowLeft, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { JoinForm } from "@/components/meeting-forms";
import { api, defaultDisplayName, enterMeeting, formattedId, retainedName, type Meeting } from "@/lib/api";

export function InvitePage({ id }: { id: string }) {
  const router = useRouter();
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [name, setName] = useState(defaultDisplayName);
  const [loadError, setLoadError] = useState("");
  const [joinError, setJoinError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(retainedName());
    if (!/^\d{10}$/.test(id)) {
      setLoadError("This invitation has an invalid meeting ID.");
      return;
    }
    const controller = new AbortController();
    api<Meeting>(`/api/meetings/${id}`, { signal: controller.signal })
      .then((result) => setMeeting(result))
      .catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [id]);

  async function joinMeeting(meetingId: string, displayName: string) {
    if (busy) return;
    setBusy(true);
    setJoinError("");
    try {
      router.push(await enterMeeting(meetingId, displayName));
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : "Couldn’t join this meeting. Please try again.");
      setBusy(false);
    }
  }

  return <main className="invite-page">
    <Brand />
    <section className="invite-card" aria-labelledby="invite-title">
      <span className="dialog-icon"><Video size={22} /></span>
      <h1 id="invite-title">{meeting?.title || "Join a meeting"}</h1>
      {loadError && <p className="dialog-description" role="alert">{loadError}</p>}
      {!meeting && !loadError && <p className="dialog-description" role="status">Checking invitation…</p>}
      {meeting && <>
        <p className="detail-time">Meeting ID <strong>{formattedId(id)}</strong></p>
        {meeting.description && <p className="dialog-description">{meeting.description}</p>}
        {meeting.status === "ended" ? <p className="dialog-description">This meeting has ended.</p> :
          <JoinForm meetingId={id} initialName={name} onSubmit={joinMeeting} busy={busy} error={joinError} />}
      </>}
      <Link className="invite-back" href="/"><ArrowLeft size={15} /> Back to Huddle</Link>
    </section>
  </main>;
}
