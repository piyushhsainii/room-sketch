import type { NextConfig } from "next";

const nextConfig = {
  async headers() {
    return [{
      source: "/mcp/authorize",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "Referrer-Policy", value: "no-referrer" },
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
