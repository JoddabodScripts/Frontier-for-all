import type { NextConfig } from "next";

/**
 * The OAuth endpoints are documented at their short, standard addresses.
 * These rewrites keep the route handlers organised under /api while /token,
 * /device/code and /device/token stay where an integrator expects them.
 */
const nextConfig: NextConfig = {
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/token", destination: "/api/oauth/token" },
        { source: "/revoke", destination: "/api/oauth/revoke" },
        { source: "/device/code", destination: "/api/device/code" },
        { source: "/device/token", destination: "/api/device/token" },
        {
          source: "/.well-known/oauth-authorization-server",
          destination: "/api/oauth/metadata",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
      {
        // The embeddable button is meant to be loaded by partner sites.
        source: "/frontier-button.js",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
    ];
  },
};

export default nextConfig;
