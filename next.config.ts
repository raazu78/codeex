import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    const destination = process.env.DEMO_REDIRECT_ORIGIN;
    return destination && process.env.VERCEL_ENV === "production"
      ? [{ source: "/", destination, permanent: false }]
      : [];
  },
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
