import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "");
  const proxy = {
    "/api": {
      target:
        process.env.API_TARGET || "http://127.0.0.1:" + (env.API_PORT || 8000),
      ws: true,
    },
  };
  const headers = {
    "Content-Security-Policy":
      "default-src 'self'; connect-src 'self' ws://localhost:* ws://127.0.0.1:*; script-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'",
    "Referrer-Policy": "no-referrer",
  };
  const server = {
    host: env.WEB_HOST || "127.0.0.1",
    port: Number(env.WEB_PORT || 5173),
    strictPort: true,
    proxy,
    headers,
  };
  return {
    server: {
      ...server,
      fs: { allow: [".", "../backend/app/rules.json"] },
      headers: {
        ...headers,
        "Content-Security-Policy": headers["Content-Security-Policy"].replace(
          "script-src 'self'",
          "script-src 'self' 'unsafe-inline'",
        ),
      },
    },
    preview: server,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        registerType: "autoUpdate",
        injectManifest: { globPatterns: ["**/*.{html,js,css,woff2,svg,png}"] },
        manifest: {
          name: "Enigma Shield",
          short_name: "Shield",
          description: "Screen messages and verify family emergencies",
          theme_color: "#070B0A",
          background_color: "#070B0A",
          display: "standalone",
          start_url: "/",
          icons: [192, 512].map((size) => ({
            src: "/icons/" + size + ".png",
            sizes: size + "x" + size,
            type: "image/png",
            purpose: "any maskable",
          })),
          share_target: {
            action: "/share",
            method: "POST",
            enctype: "multipart/form-data",
            params: {
              text: "text",
              files: [
                {
                  name: "media",
                  accept: [
                    "image/png",
                    "image/jpeg",
                    "image/webp",
                    "audio/wav",
                    "audio/mpeg",
                    "audio/mp4",
                    "audio/ogg",
                    "audio/webm",
                  ],
                },
              ],
            },
          },
        },
      }),
    ],
  };
});
