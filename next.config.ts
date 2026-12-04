import type { NextConfig } from "next";
import { origenR2 } from "./lib/adjuntos/r2-config";

const isDev = process.env.NODE_ENV !== "production";

// Con Cloudflare R2, el navegador sube los archivos directo allí y los ve desde allí:
// se permite SOLO el host de la cuenta configurada. Se evalúa al compilar.
const r2 = origenR2(process.env);
const conR2 = r2 ? ` ${r2}` : "";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${conR2}`,
  // Sin media-src, default-src bloquea la vista previa (blob:) de los videos.
  `media-src 'self' blob:${conR2}`,
  "font-src 'self' data:",
  `connect-src 'self'${conR2}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  serverExternalPackages: ["mssql", "tedious"],
  poweredByHeader: false,
  // Las pantallas anteriores ya no existen. El login todavía envía a /dashboard
  // y /admin, así que esas direcciones llevan a las vistas nuevas.
  async redirects() {
    return [
      { source: "/", destination: "/login", permanent: false },
      { source: "/dashboard", destination: "/portal", permanent: false },
      { source: "/admin", destination: "/mesa", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "geolocation=(), camera=(), microphone=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
