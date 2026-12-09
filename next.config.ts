import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // NOTE: cacheComponents is deliberately NOT enabled. Pages in this app
  // read from MongoDB at request time and must stay dynamic; enabling
  // Cache Components risks serving prerendered shells with stale or
  // build-time data (the prerender bug class seen in WOC).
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
