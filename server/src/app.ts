import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { checkCredentials, clearFailures, isLockedOut, issueToken, recordFailure, verifyToken } from "./auth.ts";
import { config } from "./config.ts";

export const app = new Hono();

function clientKey(c: { req: { header: (name: string) => string | undefined } }): string {
  return c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

app.post("/api/login", async (c) => {
  const key = clientKey(c);
  if (isLockedOut(key)) {
    return c.json({ error: "ログイン失敗が続いたため、しばらく待ってから再度お試しください" }, 429);
  }
  const body = (await c.req.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
  const username = typeof body?.username === "string" ? body.username : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!checkCredentials(username, password)) {
    recordFailure(key);
    return c.json({ error: "ユーザ名またはパスワードが違います" }, 401);
  }
  clearFailures(key);
  return c.json({ user: username, ...issueToken(username) });
});

app.get("/api/me", (c) => {
  const token = c.req.header("authorization")?.replace(/^Bearer /, "");
  const payload = verifyToken(token);
  if (!payload) return c.json({ error: "unauthorized" }, 401);
  return c.json({ user: payload.u, expiresAt: payload.exp });
});

app.all("/api/*", (c) => c.json({ error: "not found" }, 404));

// ビルド済みの画面を配信（SPAなので未知のパスは index.html を返す）
const root = path.relative(process.cwd(), config.webDist) || ".";
// 物理演算などの大きなファイルを、回線の遅い端末でも読み込みやすくする
app.use("/assets/*", compress());
app.use("/*", serveStatic({ root }));
app.get("*", (c) => {
  // 再ビルドで中身が変わるので毎回読み込む
  const indexPath = path.join(config.webDist, "index.html");
  if (!existsSync(indexPath)) {
    return c.text("画面がビルドされていません。`npm run build` を実行してください。", 503);
  }
  return c.html(readFileSync(indexPath, "utf8"));
});
