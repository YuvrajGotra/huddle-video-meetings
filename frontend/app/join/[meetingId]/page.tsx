import type { Metadata } from "next";
import { InvitePage } from "@/components/invite-page";

export const metadata: Metadata = { title: "Join meeting" };

export default async function JoinPage({ params }: { params: Promise<{ meetingId: string }> }) {
  const { meetingId } = await params;
  return <InvitePage id={meetingId} />;
}
