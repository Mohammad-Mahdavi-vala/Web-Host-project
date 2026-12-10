
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const HOST = "0.0.0.0";
const PORT = 3000;
const ROOT = __dirname;

const LIMIT = 60;
const WINDOW = 60_000;

const blocked = new Map();
const requests = new Map();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon"
};

function getIP(req) {
  return (req.socket.remoteAddress || "unknown")
    .replace(/^::ffff:/, "");
}

function ban(ip) {
  const old = blocked.get(ip);
  const duration = old
    ? Math.min(old.duration * 6, 24 * 60 * 60 * 1000)
    : 5 * 60 * 1000;

  blocked.set(ip, {
    until: Date.now() + duration,
    duration
  });

  console.log("[BAN]", ip, duration / 1000, "seconds");
}

function sendBanPage(res) {
  const phrases = ["نلبکی", "زنده باشی"];
  const phrase = phrases[Math.floor(Math.random() * phrases.length)];

  res.writeHead(403, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store"
  });

  res.end(`<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>دسترسی مسدود شد</title>
<style>
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #080d18;
  color: white;
  font-family: Tahoma, sans-serif;
  text-align: center;
}
main { padding: 35px; }
h1 { color: #ff5364; }
.phrase { font-size: 30px; color: #36e0b0; }
</style>
</head>
<body>
<main>
<h1>دسترسی شما موقتاً مسدود شده است</h1>
<p>تعداد درخواست‌های شما بیش از حد مجاز بوده است.</p>
<div class="phrase">${phrase}</div>
</main>
</body>
</html>`);
}

const server = http.createServer((req, res) => {
  const ip = getIP(req);
  const now = Date.now();

  const banInfo = blocked.get(ip);

  if (banInfo && banInfo.until > now) {
    return sendBanPage(res);
  }

  if (banInfo) blocked.delete(ip);

  let record = requests.get(ip);

  if (!record || now - record.start > WINDOW) {
    record = { start: now, count: 0 };
    requests.set(ip, record);
  }

  record.count++;

  if (record.count > LIMIT) {
    ban(ip);
    return sendBanPage(res);
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    return res.end("Method Not Allowed");
  }

  let pathname;

  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400);
    return res.end("Bad Request");
  }

  const segments = pathname.split("/");

  if (segments.some(part => part.startsWith("."))) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  if (pathname === "/") pathname = "/index.html";

  const filePath = path.resolve(ROOT, "." + pathname);

  if (!filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404);
      return res.end("Not Found");
    }

    const headers = {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cache-Control": "no-cache",
      "Content-Security-Policy": "default-src 'self' https: data:; script-src 'self' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: https:; font-src 'self' data: https:;"
    };

    res.writeHead(200, headers);

    if (req.method === "HEAD") return res.end();

    fs.createReadStream(filePath).pipe(res);
  });
});

setInterval(() => {
  const now = Date.now();

  for (const [ip, info] of blocked) {
    if (info.until <= now) blocked.delete(ip);
  }

  for (const [ip, info] of requests) {
    if (now - info.start > WINDOW * 2) requests.delete(ip);
  }
}, 60_000).unref();

server.listen(PORT, HOST, () => {
  console.log(`Security server: http://localhost:${PORT}`);
  console.log(`Network: http://0.0.0.0:${PORT}`);
});
