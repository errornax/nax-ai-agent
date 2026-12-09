import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@prisma/client"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({
          enableHsts: process.env.NEXUS_ENABLE_HSTS === "true",
        }),
      },
    ];
  },
};

export default nextConfig;
