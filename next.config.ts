import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'export',
  basePath: '/rummikub',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
