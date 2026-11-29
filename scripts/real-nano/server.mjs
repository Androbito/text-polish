
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const dir = path.dirname(new URL(import.meta.url).pathname);
const out = process.argv[2];
http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/result") { let b=""; req.on("data", c => b += c); req.on("end", () => { fs.writeFileSync(out, b); res.end("ok"); setTimeout(() => process.exit(0), 300); }); return; }
  const f = path.join(dir, req.url === "/" ? "index.html" : req.url.split("?")[0]);
  if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader("Content-Type", f.endsWith(".js") ? "text/javascript" : "text/html"); res.end(fs.readFileSync(f));
}).listen(8731, "127.0.0.1", () => console.log("listening 8731"));
