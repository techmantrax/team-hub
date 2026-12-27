import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "avatars.githubusercontent.com" }],
  },
  async redirects() {
    return [
      { source: "/", destination: "/overview", permanent: false },
      { source: "/admin/people", destination: "/people", permanent: true },
      {
        source: "/admin/sync",
        destination: "/settings/synchronization",
        permanent: true,
      },
      {
        source: "/settings",
        destination: "/settings/general",
        permanent: false,
      },
      { source: "/sign-in", destination: "/login", permanent: true },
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
