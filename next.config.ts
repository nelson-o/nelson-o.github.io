import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const baseConfig: NextConfig = {
  trailingSlash: true,
  // Keep the repository-owned AGENTS.md unchanged when starting next dev.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Required for app/global-not-found.tsx to intercept 404s site-wide.
    // Remove from experimental when this graduates to stable in a future Next.js release.
    globalNotFound: true,
  },
  images: {
    unoptimized: true,
  },
};

export default function nextConfig(phase: string): NextConfig {
  return {
    ...baseConfig,
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
    output: phase === PHASE_DEVELOPMENT_SERVER ? undefined : "export",
  };
}
