import type { NextConfig } from "next";
import path from "node:path";

const backend = process.env.HUDDLE_API_ORIGIN || "http://127.0.0.1:8000";

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  output: "standalone",
  outputFileTracingRoot: path.resolve(__dirname),
  turbopack: { root: path.resolve(__dirname) },
  poweredByHeader: false,
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/ws/:path*", destination: `${backend}/ws/:path*` },
    ];
  },
};

export default config;
