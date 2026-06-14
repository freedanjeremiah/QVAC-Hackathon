import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {},
  // The live-routing view opens a one-shot SSE that is hard to make idempotent
  // under React 19 dev strict-mode (mount → cleanup → mount double-fires the
  // stream). Disable strict mode so a single stream completes cleanly.
  reactStrictMode: false,
};

export default nextConfig;
