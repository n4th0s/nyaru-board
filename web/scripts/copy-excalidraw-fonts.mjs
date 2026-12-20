// Excalidraw のフォントを CDN ではなく自分のサーバーから配信するため public/ にコピーする
import { cpSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const entry = require.resolve("@excalidraw/excalidraw");
const src = path.join(path.dirname(entry), "fonts");
const dest = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/fonts");
if (!existsSync(src)) throw new Error(`Excalidraw fonts not found: ${src}`);
cpSync(src, dest, { recursive: true });
console.log(`copied Excalidraw fonts -> ${path.relative(process.cwd(), dest)}`);
