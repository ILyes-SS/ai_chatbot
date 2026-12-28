import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // One static page serves every chat (and every project), so the CDN can answer
  // without running a function. The page reads the id from the address.
  rewrites: async () => [
    { source: "/chats/:id([0-9a-f]{24})", destination: "/chats/view" },
    { source: "/projects/:id([0-9a-f]{24})", destination: "/projects/view" },
  ],
};

export default nextConfig;
