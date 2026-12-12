import MeetingRoom from "../../../components/meeting-room";

export default async function RoomPage({ params }: { params: Promise<{ meetingId: string }> }) {
  const { meetingId } = await params;
  return <MeetingRoom key={meetingId} meetingId={meetingId} />;
}
