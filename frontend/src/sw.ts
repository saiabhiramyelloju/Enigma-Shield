import {
  precacheAndRoute,
  cleanupOutdatedCaches,
  matchPrecache,
} from "workbox-precaching";
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: { url: string; revision: string }[];
};
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
self.skipWaiting();
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
const pending = new Map<
  string,
  { text: string; media: File | null; until: number }
>();
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/"))
    return;
  if (request.method === "POST" && url.pathname === "/share") {
    event.respondWith(
      (async () => {
        if (Number(request.headers.get("content-length")) > 10518528)
          return new Response("File too large", { status: 413 });
        const data = await request.formData(),
          file = data.get("media"),
          key = crypto.randomUUID();
        const media =
          file instanceof File &&
          file.size <= 10485760 &&
          /^(image|audio)\//.test(file.type)
            ? file
            : null;
        pending.clear();
        pending.set(key, {
          media,
          text: String(data.get("text") || "").slice(0, 5000),
          until: Date.now() + 90000,
        });
        setTimeout(() => pending.delete(key), 90000);
        return Response.redirect(url.origin + "/analyze#share=" + key, 303);
      })(),
    );
  } else if (
    request.mode === "navigate" &&
    request.method === "GET" &&
    url.pathname !== "/index.html" &&
    url.pathname !== "/" &&
    url.pathname !== "/offline.html"
  ) {
    event.respondWith(
      (async () =>
        (await matchPrecache("/index.html")) ||
        fetch(request).catch(
          async () =>
            (await matchPrecache("/offline.html")) || Response.error(),
        ))(),
    );
  }
});
self.addEventListener("message", (e) => {
  if (e.origin !== self.location.origin || typeof e.data?.share !== "string")
    return;
  const entry = pending.get(e.data.share);
  pending.delete(e.data.share);
  e.ports[0]?.postMessage(entry && entry.until > Date.now() ? entry : null);
});
