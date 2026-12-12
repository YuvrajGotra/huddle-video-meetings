import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import "./dashboard.css";
import "./forms.css";

export const metadata: Metadata = {
  title: { default: "Huddle — Meeting workspace", template: "%s · Huddle" },
  description: "Start, join, and schedule video meetings in your Huddle workspace.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
