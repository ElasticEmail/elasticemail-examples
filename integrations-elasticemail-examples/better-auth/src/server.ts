import "dotenv/config";
import { createServer } from "node:http";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";

// Better Auth serves every route under /api/auth: sign-up, sign-in, verify-email,
// request-password-reset, reset-password, sign-in/magic-link, ...
const authHandler = toNodeHandler(auth);

const server = createServer((req, res) => {
  const path = req.url?.split("?")[0] ?? "";
  if (path.startsWith("/api/auth/")) return void authHandler(req, res);
  if (path === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ status: "ok" }));
  }
  res.writeHead(404).end();
});

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => {
  console.log(`Better Auth on http://localhost:${port}/api/auth`);
});
