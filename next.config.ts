import type { NextConfig } from "next";

// The CSP restricts framing, plugins and <base> only: a script-src policy would need
// nonces for Next's inline scripts.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), screen-wake-lock=(self)" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
];

const nextConfig: NextConfig = {
  // The e2e server builds beside the normal dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The laptop's LAN address, for testing on a phone or tablet.
  allowedDevOrigins: process.env.DEV_ORIGIN ? [process.env.DEV_ORIGIN] : undefined,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  // An export file goes back in through an action; Vercel itself stops at 4.5 MB.
  // `next dev` would keep the lyrics LRCLIB answers with in memory.
  experimental: { serverActions: { bodySizeLimit: "4mb" }, serverComponentsHmrCache: false },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
