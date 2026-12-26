// إشعارات أساسي — شركة غسان القابضة (استقبال الإشعارات فقط، بدون حفظ نسخ قديمة من الموقع)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
const KIND = { wait: 1, rej: 1, rc: 1, norc: 1 };

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) {}
  const n = KIND[d.n] ? d.n : "wait";
  e.waitUntil(self.registration.showNotification(d.title || "استحقاقات بانتظار اعتمادك", {
    body: d.body || "",
    icon: "/rawabit/icons/icon-192.png",
    badge: "/rawabit/icons/badge-96.png",
    tag: d.tag || "due-wait",
    renotify: true,
    dir: "rtl",
    lang: "ar",
    data: { n }
  }));
});

// لو الموقع مفتوح نكلّمه بدون ما نعيد تحميله (عشان ما يضيع شي ينكتب)، وإلا نفتحه على الصفحة المطلوبة
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const n = (e.notification.data && e.notification.data.n) || "wait";
  const scope = new URL(self.registration.scope), url = scope.href + "?n=" + n;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    const w = ws.find(c => {
      const p = new URL(c.url).pathname;
      return c.frameType !== "nested" && (p === scope.pathname || p === scope.pathname + "index.html");
    });
    if (!w) return self.clients.openWindow(url);
    w.postMessage({ asasiNav: n });
    return w.focus().catch(() => self.clients.openWindow(url));
  }));
});
