/* ═══════════════════════════════════════════════════════════════
   دیدبان — سرویس‌ورکر (نسخهٔ ۰٫۹٫۲ / version 11)
   • پوستهٔ برنامه در کش (بدون کشیدن version.json)
   • version.json همیشه شبکه‌اول و بدون بازگشت به کش → بررسی نسخه دقیق
   • به‌روزرسانی با جریان SKIP_WAITING ← رفرش صفحه
   • Web Push + notificationclick
   ═══════════════════════════════════════════════════════════════ */
const CACHE = "didban-shell-v11";
const APP_VERSION = 11;
/* فقط پوستهٔ برنامه — version.json عمداً در اینجا نیست */
const SHELL = ["./", "./index.html"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})
  );
  // بدون skipWaiting خودکار: به‌روزرسانی فقط با اجازهٔ کاربر (دکمهٔ «رفرش صفحه»)
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});

/* جریان SKIP_WAITING — صفحه هنگامی که کاربر «رفرش صفحه» را زد پیام می‌فرستد */
self.addEventListener("message", event => {
  const d = event.data;
  if(d === "SKIP_WAITING" || (d && d.type === "SKIP_WAITING")){
    self.skipWaiting();
    return;
  }
  if(d && d.type === "PING" && event.source){
    try{ event.source.postMessage({ type:"PONG", version:APP_VERSION }); }catch(e){}
  }
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if(req.method !== "GET") return;
  let url;
  try{ url = new URL(req.url); }catch(e){ return; }

  /* درخواست‌های Supabase همیشه عبور می‌کنند (بدون دخالت کش) */
  if(url.origin !== self.location.origin){
    if(/supabase/i.test(url.hostname)) return;
    return;
  }
  if(/\/auth\/v1\/|\/rest\/v1\/|\/storage\/v1\/|\/realtime\//.test(url.pathname)) return;

  /* version.json: شبکه‌اول، بدون cache و بدون بازگشت به نسخهٔ کهنه */
  if(/\/version\.json$/.test(url.pathname)){
    event.respondWith(fetch(new Request(url.href, { cache:"no-store", headers:{ "Cache-Control":"no-cache" } })));
    return;
  }

  /* بقیهٔ دارایی‌های هم‌دامنه: شبکه اول ← کش ← پوسته (برای حالت آفلاین) */
  event.respondWith(
    fetch(req).then(res => {
      if(res && res.status === 200 && res.type === "basic"){
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() =>
      caches.match(req).then(m => m || caches.match("./index.html"))
    )
  );
});

/* ── Web Push ── */
self.addEventListener("push", event => {
  let data = { title:"دیدبان", body:"پیام تازه دارید." };
  try{
    if(event.data) data = Object.assign(data, event.data.json());
  }catch(e){
    if(event.data){ try{ data.body = event.data.text(); }catch(_){} }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "دیدبان", {
      body: data.body || "",
      icon: data.icon || undefined,
      badge: data.badge || undefined,
      tag: data.tag || "didban-push",
      renotify: true,
      data: data.data || { url:"./" }
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil(
    clients.matchAll({ type:"window", includeUncontrolled:true }).then(list => {
      for(const c of list){
        if("focus" in c) return c.focus();
      }
      if(clients.openWindow) return clients.openWindow(target);
    }).catch(() => {})
  );
});
