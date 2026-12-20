// ビルドが最後まで成功したときだけ dist を入れ替える（途中で失敗しても古い画面が残るように）
import { existsSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const next = path.join(root, ".dist-next");
const dist = path.join(root, "dist");
const old = path.join(root, ".dist-old");

if (!existsSync(path.join(next, "index.html"))) {
  console.error("ビルド結果が見つからないため、dist は入れ替えませんでした");
  process.exit(1);
}
rmSync(old, { recursive: true, force: true });
if (existsSync(dist)) renameSync(dist, old);
renameSync(next, dist);
rmSync(old, { recursive: true, force: true });
console.log("dist を新しいビルドに入れ替えました");
