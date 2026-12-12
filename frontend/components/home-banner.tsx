"use client";

import { CalendarDays, Clock3, LogIn, Video } from "lucide-react";
import { useEffect, useState } from "react";

type HomeBannerProps = {
  name: string;
  starting: boolean;
  onStart: () => void;
  onJoin: () => void;
  onSchedule: () => void;
};

function greeting(now: Date | null) {
  if (!now) return "Welcome back";
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function HomeBanner({ name, starting, onStart, onJoin, onSchedule }: HomeBannerProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    // Use the visitor’s local clock, including when they return to an idle tab.
    const updateClock = () => setNow(new Date());
    updateClock();
    const timer = window.setInterval(updateClock, 10000);
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, []);

  const date = now?.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const time = now?.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

  return (
    <section className="home-banner" aria-labelledby="welcome-heading">
      <h1 id="welcome-heading">{greeting(now)}, {name.split(/\s+/)[0]}</h1>
      <time className="local-time" dateTime={now?.toISOString()}>
        {now && <><Clock3 size={18} /> {time} <span>·</span> {date}</>}
      </time>
      <div className="meeting-shortcuts">
        <button className="button primary" onClick={onStart} disabled={starting}>
          <Video size={20} /> <span>{starting ? "Starting…" : "New meeting"}</span>
        </button>
        <button className="button" onClick={onJoin}>
          <LogIn size={20} /> <span>Join meeting</span>
        </button>
        <button className="button" onClick={onSchedule}>
          <CalendarDays size={20} /> <span>Schedule meeting</span>
        </button>
      </div>
    </section>
  );
}
