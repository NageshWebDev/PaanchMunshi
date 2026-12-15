import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://lh3.googleusercontent.com",
      "font-src 'self' data:",
      "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://gmail.googleapis.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://accounts.google.com",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Shared with the client so daakiyaIntent remounts when the agent loop is on.
  env: {
    DAAKIYA_AGENT: process.env.DAAKIYA_AGENT ?? "",
  },
  // Authenticated pages read Mongo and cookies on every request.
  cacheComponents: false,
  agentRules: false,
  // The dev MCP logger appends every browser console line to
  // .next/dev/logs/next-development.log. Turbopack treats that write as a
  // source change, Fast Refresh reloads the page, and the next console line
  // starts the cycle again.
  experimental: {
    mcpServer: false,
  },
  serverExternalPackages: ["mongoose", "unpdf", "pdfjs-dist"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async redirects() {
    return [
      { source: "/desk/mail", destination: "/desk?bot=mail", permanent: false },
      { source: "/desk/resume", destination: "/desk?bot=resume", permanent: false },
      { source: "/desk/apply", destination: "/desk?bot=apply", permanent: false },
      { source: "/desk/interview", destination: "/desk?bot=interview", permanent: false },
      { source: "/desk/settings", destination: "/settings", permanent: false },
      { source: "/desk/panchayat", destination: "/desk/roznamcha", permanent: false },
      { source: "/get-started", destination: "/desk", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
