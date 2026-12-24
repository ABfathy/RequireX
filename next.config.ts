import type { NextConfig } from "next";

const rootDir = process.cwd();

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (ignored by Vercel).
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  outputFileTracingRoot: rootDir,
  // Mermaid/DOMPurify are loaded at runtime on the server for diagram
  // validation; keep them out of the bundle so both resolve to one instance.
  serverExternalPackages: ["mermaid", "dompurify"],
  turbopack: {
    root: rootDir,
  },
  experimental: {
    // Requests pass through the auth proxy (src/proxy.ts), which buffers
    // bodies up to this size. Audio uploads can be up to 128 MB.
    proxyClientMaxBodySize: "130mb",
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.clerk.com",
      },
    ],
  },
};

export default nextConfig;
