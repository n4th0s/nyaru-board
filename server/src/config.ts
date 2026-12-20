import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..");

const dataDir = path.resolve(serverRoot, process.env.DATA_DIR ?? "data");
mkdirSync(dataDir, { recursive: true });

function loadSessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // 未設定ならデータフォルダに生成して使い回す（再起動してもログイン状態が切れないように）
  const file = path.join(dataDir, "session-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const passwordHash = process.env.ADMIN_PASSWORD_HASH;
if (!passwordHash) {
  console.error(
    "ADMIN_PASSWORD_HASH が設定されていません。`npm run hash-password` でハッシュを作り、server/.env に設定してください。",
  );
  process.exit(1);
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  host: process.env.HOST ?? "0.0.0.0",
  adminUser: process.env.ADMIN_USER ?? "admin",
  adminPasswordHash: passwordHash,
  sessionSecret: loadSessionSecret(),
  sessionDays: Number(process.env.SESSION_DAYS ?? 30),
  dataDir,
  webDist: path.resolve(serverRoot, "../web/dist"),
};
