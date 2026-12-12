import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard";

export const metadata: Metadata = { title: "Meetings" };

export default function MeetingsPage() {
  return <Dashboard meetingsPage />;
}
