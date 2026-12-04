import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { resolve, extname, sep } from "node:path";

const root = resolve("dist");
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};
createServer((request, response) => {
  if (!["GET", "HEAD"].includes(request.method)) {
    response.writeHead(405);
    response.end();
    return;
  }
  let path;
  try {
    path = decodeURIComponent(
      new URL(request.url, "http://localhost").pathname,
    );
  } catch {
    response.writeHead(400);
    response.end();
    return;
  }
  let file = resolve(root, "." + path);
  if (file !== root && !file.startsWith(root + sep)) {
    response.writeHead(403);
    response.end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory())
    file = resolve(root, "index.html");
  response.setHeader(
    "Content-Type",
    (mime[extname(file)] || "application/octet-stream") +
      ([".html", ".js", ".mjs", ".css"].includes(extname(file))
        ? "; charset=utf-8"
        : ""),
  );
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "same-origin");
  response.setHeader("Permissions-Policy", "microphone=(self)");
  response.setHeader(
    "Cache-Control",
    file.includes("/assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  );
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  const stream = createReadStream(file);
  stream.on("error", () => {
    response.statusCode = 500;
    response.end();
  });
  stream.pipe(response);
}).listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
  console.log(`Nocturne Studio listening on ${process.env.PORT || 3000}`),
);
