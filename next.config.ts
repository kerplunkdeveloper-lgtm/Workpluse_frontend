
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const useRemoteApi =
  process.env.NEXT_PUBLIC_USE_REMOTE_API === "true";

const configuredBackendApiUrl =
  isDev && !useRemoteApi
    ? process.env.NEXT_PUBLIC_LOCAL_API_URL ||
      "http://localhost:5000/api"
    : process.env.NEXT_PUBLIC_API_URL;

if (!configuredBackendApiUrl) {
  throw new Error(
    "NEXT_PUBLIC_API_URL is required for production builds"
  );
}

const backendApiUrl =
  configuredBackendApiUrl.replace(/\/+$/, "");

const scriptSrc = [
  "'self'",
  "'unsafe-inline'",
  ...(isDev ? ["'unsafe-eval'"] : []),
  "https://checkout.razorpay.com",
  "https://accounts.google.com",
  "https://maps.googleapis.com",
  "https://maps.gstatic.com",
  "https://www.googletagmanager.com",
  "https://www.gstatic.com", // Firebase SDK — required
].join(" ");

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "form-action 'self'",
  `script-src ${scriptSrc}`,
  "style-src 'self' 'unsafe-inline' https://accounts.google.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: wss: https://www.google-analytics.com https://region1.google-analytics.com",
  // Authenticated document previews are fetched as Blob URLs before being
  // rendered in the PDF iframe. Allow only same-origin/Blob frames; external
  // frame sources remain explicitly allow-listed below.
  "frame-src 'self' blob: https://res.cloudinary.com https://checkout.razorpay.com https://api.razorpay.com https://accounts.google.com https://www.google.com https://maps.google.com",
  "worker-src 'self' blob:",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
  },

  async headers() {
    const headers = [
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "Permissions-Policy",
        value:
          "camera=(), microphone=(), geolocation=(self), browsing-topics=()",
      },
      {
        key: "Content-Security-Policy",
        value: contentSecurityPolicy,
      },
    ];

    if (!isDev) {
      headers.push({
        key: "Strict-Transport-Security",
        value:
          "max-age=63072000; includeSubDomains; preload",
      });
    }

    return [{ source: "/:path*", headers }];
  },

  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendApiUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
