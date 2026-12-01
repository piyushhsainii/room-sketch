import type { NextConfig } from "next";

const nextConfig = {
  async headers() {
    return [{
      source: "/mcp/authorize",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        // Keep the browser's Origin on the same-origin consent form POST.
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Cache-Control", value: "no-store" },
      ],
    }];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "dl.ambientcg.com",
      },
    ],
  },
  // ... rest of your config
};

export default nextConfig;
