import path from "node:path";
import type { NextConfig } from "next";

// Monorepo root (ADR-0012). The shared root .env is loaded by the dev/start scripts via
// node --env-file-if-exists; Next.js worker processes inherit it.
const repoRoot = path.resolve(__dirname, "../..");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: repoRoot,
  poweredByHeader: false,
  devIndicators: false,
  typedRoutes: false,
  // Migration step 2 (ADR-0012): the browser only talks to the web origin; /api/v1/* is proxied to the
  // NestJS API so session cookies stay first-party. Unset ATLAS_API_URL to roll back (no proxy).
  async rewrites() {
    const api = process.env.ATLAS_API_URL;
    return api ? [{ source: "/api/v1/:path*", destination: `${api.replace(/\/$/, "")}/api/v1/:path*` }] : [];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
