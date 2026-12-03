import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  // The dev "N" bubble sat on top of the New Bill tab on phones
  devIndicators: false,
  // scripts/verify.sh runs a second dev server for the tests (own database, ADR 0014);
  // it needs its own build folder so it does not clash with a running `pnpm dev`.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Every screen in this app is per-request (logged-in, live stock), so Cache Components /
  // partial prefetching add complexity without benefit. Plain dynamic rendering instead.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;

// Gives `next dev` access to Cloudflare bindings (R2 `FILES`) through wrangler.
initOpenNextCloudflareForDev();
