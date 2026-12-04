import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  images: {
    // Staff photo uploads (Vercel Blob). Everything else is bundled under /images.
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  // One photo per request (≤ 4 MB) plus multipart overhead; Vercel functions accept up to 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4.4mb" } },
  outputFileTracingIncludes: {
    "/api/hub/[[...path]]": ["./assets/fonts/**/*"],
    "/api/hub/[...path]": ["./assets/fonts/**/*"],
    "/api/platform/[...path]": ["./assets/fonts/**/*"],
  },
  async redirects() {
    // There is no separate places index: the catalog lives at /explore.
    return [{ source: "/places", destination: "/explore", permanent: true }];
  },
  async headers() {
    const cameraHosts = [
      "ipcam.kz",
      ...(process.env.CAMERA_ALLOWED_HOSTS || "").split(","),
    ]
      .map((host) => host.trim().toLowerCase())
      .filter((host) => /^[a-z0-9]+(?:[.-][a-z0-9]+)*\.[a-z]{2,}$/.test(host))
      .map((host) => `https://${host}`)
      .join(" ");
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `media-src 'self' blob: ${cameraHosts}; frame-src 'none'; connect-src 'self' ${cameraHosts}`,
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;
