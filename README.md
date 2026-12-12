# Huddle

Huddle is a browser-based meeting workspace built for the SDE fullstack assignment. Start a call from the dashboard, invite someone with a link or meeting ID, or schedule a meeting for later. The meeting workflows follow Zoom Web App conventions and use Huddle’s own visual design. [Zoom Web App workflow reference](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064261)

## Features

- Responsive dashboard with upcoming and recent meetings, sample records, and quick access to start, join, or schedule a meeting.
- Instant meetings with a unique ten-digit ID and a shareable link. Guests can join from the link or enter the ID and provide a display name.
- Scheduled meetings with a title, description, local date and time, and duration. The browser sends a UTC timestamp to the API and formats times in the viewer’s time zone.
- Live audio and video, a participant list, chat, and host controls to mute all, remove an attendee, or end the meeting.

## Run locally

You need Node.js 22, npm, and Python 3.11 or later. Run both processes from terminals opened in the repository root.

### Start FastAPI

On Windows PowerShell, create the virtual environment and use its Python executable directly.

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

On macOS or Linux, use the Unix virtual environment paths.

```sh
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

FastAPI initializes SQLite under `backend/data/` on startup. Open the API documentation at [localhost:8000/api/docs](http://localhost:8000/api/docs).

### Start Next.js

```sh
cd frontend
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The Next.js development server forwards `/api/*` and `/ws/*` to FastAPI.

### Try a meeting

1. On the dashboard, select **New Meeting**. Copy the invite from the room.
2. Open the link in a second browser window and enter a display name. Join and confirm both names appear in the participant list.
3. Enable the microphone or camera in each room and grant the browser permission. Use headphones or leave one mic muted if both windows are on the same device.
4. Send a chat message from either window. From the host window, try **Mute all** and then end the meeting.
5. Return to the dashboard and schedule a future meeting. Refresh and verify that the meeting appears in **Upcoming**. Use its invite to try joining by ID.

Camera and microphone access require browser permission and a secure context. Use localhost for development and HTTPS for public deployments. [MDN on media device permissions](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

## Stack and data model

- **Frontend** uses Next.js App Router, React, TypeScript, and CSS for the dashboard, guest preflight, and room.
- **Backend** uses FastAPI for meeting operations and WebSocket signaling. The browser establishes peer-to-peer media streams with WebRTC. FastAPI coordinates offers, answers, and ICE candidates and relays room events over WebSocket.
- **Database** uses SQLite with foreign keys, validation constraints, and indexes. The schema lives in `backend/app/schema.sql`.

| Table | Purpose |
| --- | --- |
| `workspaces` | One anonymous workspace per browser profile with an idempotent sample-data seed. |
| `meetings` | A workspace’s meetings, timestamps, durations, statuses, and hashed host capabilities. The meeting ID is the primary key. |
| `participants` | One row per participant session, related to a meeting. Includes display name, role, attendance timestamps and a hashed session capability. |

Meeting links contain the meeting ID. The host capability is issued to the creating browser and authorizes host actions. Guests receive separate participant capabilities for their own WebSocket sessions. Meeting and attendance records persist in SQLite. Live presence and chat exist only for the running room. The assignment uses a default profile and anonymous workspaces so there is no account setup.

## Configuration

| Setting | Applies to | Default and purpose |
| --- | --- | --- |
| `HUDDLE_DB_PATH` | FastAPI | `backend/data/huddle.sqlite3` in local development, `/var/lib/huddle/huddle.sqlite3` in Docker. |
| `HUDDLE_ALLOWED_ORIGINS` | FastAPI | Optional comma-separated list of extra frontend origins for a split deployment. |
| `HUDDLE_TRUST_LOCAL_PROXY` | FastAPI | Enabled in Docker to trust Next.js forwarding the browser’s host from loopback. |
| `HUDDLE_API_ORIGIN` | Next.js | API and signaling rewrite target. Set before starting development or building for production. Docker uses the default `http://127.0.0.1:8000`. |
| `NEXT_PUBLIC_WS_ORIGIN` | Next.js | Optional browser-visible WebSocket origin, set at build time. Defaults to the page origin. |
| `NEXT_PUBLIC_TURN_URL`, `NEXT_PUBLIC_TURN_USERNAME`, `NEXT_PUBLIC_TURN_CREDENTIAL` | Next.js | Optional values for a TURN relay. Supply all three at build time to enable it. |

The default ICE configuration uses a public STUN endpoint. Some combinations of NAT and firewall require a TURN relay for media to connect across networks. The `NEXT_PUBLIC_TURN_*` values appear in the browser bundle. Use credentials intended for client use and protect long-lived relay secrets server-side. [WebRTC connectivity and ICE](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Connectivity)

The demo uses one app replica and one Uvicorn worker, so attendees in the same room always reach the same in-memory signaling state. Each attendee establishes a WebRTC connection with every other attendee, which suits small meetings.

## Follow a meeting through the code

1. `frontend/components/dashboard.tsx` handles the three dashboard actions. The join and scheduling forms live in `meeting-forms.tsx`.
2. `backend/app/main.py` defines the API routes. `repository.py` reads and writes the tables in `schema.sql`.
3. On entry, the browser receives a participant token. `frontend/lib/use-room.ts` uses it to open the room WebSocket, and `backend/app/rooms.py` manages presence and checks host permissions.
4. `frontend/lib/room-signaling.ts` exchanges WebRTC connection details over the WebSocket. The browsers send media directly or through a TURN relay when configured and needed.

## Deploy

### Test the production container locally

From the repository root, build the image and run it with a named volume.

```sh
docker build -t huddle .
docker run --rm -p 10000:10000 -v huddle-data:/var/lib/huddle huddle
```

Open [localhost:10000](http://localhost:10000) and check [the health endpoint](http://localhost:10000/api/health). Next.js serves the public origin and forwards API and WebSocket requests to FastAPI inside the container. The named volume preserves the SQLite database when the container is replaced.

### Deploy on Render

1. Put this directory at the root of its own public GitHub repository.
2. In Render, create a Blueprint and select the repository. The included `render.yaml` provisions a Docker web service with an attached disk and an API health check.
3. Review Render’s pricing before applying the Blueprint. The persistent disk requires a paid instance. A free preview can run the image without a disk, but its meetings and attendance records will be lost on a restart or redeploy. [Render persistent disks](https://render.com/docs/disks)
4. After the deploy succeeds, open the Render URL, schedule a meeting, and join a call from two windows. Confirm that the generated invite uses the public HTTPS URL.

Submit the public GitHub repository URL and the Render service URL.
