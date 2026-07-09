import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Disable experimental features that might fail on Vercel
  // output: "standalone", // Removed - might cause issues on Vercel
  // Server actions config removed
  poweredByHeader: false,
  compress: true,
  // Larger request body limit
  experimental: {
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
