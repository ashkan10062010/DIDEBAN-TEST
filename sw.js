/* ═══════════════════════════════════════════════════════════════
   دیدبان — سرویس‌ورکر (نسخهٔ ۰٫۹٫۲ / version 11)
   • پوستهٔ برنامه در کش (بدون کشیدن version.json)
   • version.json همیشه شبکه‌اول، بدون cache و بدون بازگشت به نسخهٔ کهنه
     در خطای شبکه/آفلاین → پاسخ تمیز 503 JSON با بدنهٔ {"offline":true}
   • به‌روزرسانی فقط با جریان SKIP_WAITING (بدون skipWaiting خودکار)
   • Web Push + notificationclick
   ═══════════════════════════════════════════════════════════════ */
const CACHE = "didban-shell-v11";
const APP_VERSION = 11;
/* فقط پوستهٔ برنامه — version.json عمداً در پیش‌ذخیره نیست */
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

/* پاسخ تمیز JSON برای شرایط آفلاین — بدون خطای uncaught در کنسول */
function offlineJSON(detail){
  return new Response(JSON.stringify({ offline:true, error:"offline", detail: detail || "" }), {
    status: 503,
    statusText: "Service Unavailable",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate"
    }
  });
}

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

  /* version.json: شبکه‌اول، بدون cache، بدون بازگشت به کش — و مدیریت تمیز خطا */
  if(/\/version\.json$/.test(url.pathname)){
    event.respondWith(
      fetch(new Request(url.href, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" }
      })).then(res => {
        if(!res) return offlineJSON("empty response");
        return res;                       // پاسخ سرور (حتی ۴۰۴) بدون دست‌کاری برگردانده می‌شود
      }).catch(err => {
        console.warn("[sw] version.json network-first failed:", (err && err.message) || err);
        return offlineJSON("network");    // آفلاین/DNS/تایم‌اوت → ۵۰۳ JSON به‌جای throw
      })
    );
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
      caches.match(req).then(m => m || caches.match("./index.html") || offlineJSON("shell"))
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
    }).catch(() => {})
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
