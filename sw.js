/**
 * 安心桥 · Service Worker
 *
 * 功能：
 * - 缓存策略：Cache-First（静态资源）/ Network-First（HTML）
 * - 离线可用：用户可在无网络时打开已访问过的页面
 * - 版本管理：缓存名称包含版本号，更新时自动清除旧缓存
 *
 * 生命周期：
 * - install：预缓存核心文件
 * - activate：清理旧版本缓存
 * - fetch：按策略拦截请求
 */

const CACHE_VERSION = 'v1.0.0';
const STATIC_CACHE = `anxin-bridge-static-${CACHE_VERSION}`;
const DYNAMIC_CACHE = `anxin-bridge-dynamic-${CACHE_VERSION}`;

// install 阶段：预缓存核心文件
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll([
        '/',
        '/index.html',
      ]);
    })
  );
  // 立即激活新 SW
  self.skipWaiting();
});

// activate 阶段：清理旧版本缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key.startsWith('anxin-bridge-') && key !== STATIC_CACHE && key !== DYNAMIC_CACHE)
          .map((key) => caches.delete(key))
      );
    })
  );
  // 立即接管所有页面
  self.clients.claim();
});

// fetch 阶段：根据请求类型选择缓存策略
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 跳过非 GET 请求和 chrome-extension 等特殊协议
  if (request.method !== 'GET' || url.protocol === 'chrome-extension:') {
    return;
  }

  // 跳过外部请求（CDN / 字体 / API）
  if (url.origin !== location.origin) {
    // 字体等外部资源：使用 Stale-While-Revalidate
    event.respondWith(
      caches.open(DYNAMIC_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const fetchPromise = fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          });
          return cached || fetchPromise;
        })
      )
    );
    return;
  }

  // 同源请求：静态资源用 Cache-First，HTML 用 Network-First
  if (
    request.destination === 'style' ||
    request.destination === 'script' ||
    request.destination === 'image' ||
    request.destination === 'font'
  ) {
    // 静态资源：Cache-First
    event.respondWith(
      caches.match(request).then((cached) => {
        return cached || fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
  } else {
    // HTML 页面：Network-First（保证内容最新）
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(DYNAMIC_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});

/* ===== 消息处理 ===== */
// 允许主线程通知 SW 更新
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
});
