/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { keepSharedFiles } from './share/shared';
import { OFFLINE_CACHE } from './export/ocrOffline';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

// "Udostępnij do DuckFix": keep the shared files, then open the app, which picks them up
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return;
  event.respondWith(
    (async () => {
      try {
        await keepSharedFiles(caches, self.registration.scope, await event.request.formData());
      } catch {
        // nothing usable was shared: just open the app
      }
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })(),
  );
});

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// the app is one page: every navigation inside the scope gets index.html (offline too), except the
// pages of their own (the privacy policy, the calibration page), which open as they are
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/\/prywatnosc\/?$/, /\/privacy\/?$/, /\/calibrate\.html$/],
  }),
);

// text recognition files (none is part of the install, see ocrOffline.ts): kept on first use, in the
// background after the start or from "Rozpoznawanie tekstu bez internetu", then served without internet
registerRoute(
  ({ url }) => /\/(tessdata\/[a-z]+\.traineddata|tesseract\/[\w.-]+\.js)$/.test(url.pathname),
  new CacheFirst({ cacheName: OFFLINE_CACHE, plugins: [new ExpirationPlugin({ maxEntries: 16 })] }),
);
// the files of an earlier recognition version (and the old name) are not needed any more
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('duckfix-ocr-') && n !== OFFLINE_CACHE).map((n) => caches.delete(n)))),
  );
});

// "Odśwież" in the update prompt
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
