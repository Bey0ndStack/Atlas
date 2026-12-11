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

// Static assets under public/ are not fingerprinted; let browsers and CDNs reuse them for a day and
// revalidate in the background. (/_next/static is already immutable; fonts are bundled and fingerprinted.)
const publicAssetCache = [
  { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
];

// @atlas/domain's exports map only exposes its barrel, which is one CommonJS graph (zod, XML parser, the
// catalog and every rule). Client chunks that need one small module deep-import it as
// `@atlas/domain-dist/<path>` so they do not pull the whole graph (types still come from "@atlas/domain").
// Keep in sync with the tsconfig.json paths and vitest.config.mts alias.
const domainDist = path.join(repoRoot, "packages/domain/dist");

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: repoRoot,
  poweredByHeader: false,
  devIndicators: false,
  typedRoutes: false,
  experimental: {
    // Rewrites `import { A } from "lucide-react"` to per-icon imports (already a Next default; explicit so it
    // survives a default change).
    optimizePackageImports: ["lucide-react", "@xyflow/react"],
  },
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@atlas/domain-dist": domainDist,
    };
    return config;
  },
  // Migration step 2 (ADR-0012): the browser only talks to the web origin; /api/v1/* is proxied to the
  // NestJS API so session cookies stay first-party. Unset ATLAS_API_URL to roll back (no proxy).
  async rewrites() {
    const api = process.env.ATLAS_API_URL;
    return api ? [{ source: "/api/v1/:path*", destination: `${api.replace(/\/$/, "")}/api/v1/:path*` }] : [];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/brand/:path*", headers: publicAssetCache },
      { source: "/icons/:path*", headers: publicAssetCache },
      {
        source: "/:file(favicon.*|apple-touch-icon.png|icon-512.png|atlas-og-image.png)",
        headers: publicAssetCache,
      },
    ];
  },
};

export default nextConfig;
