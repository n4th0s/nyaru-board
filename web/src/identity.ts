// 全員が同じ admin アカウントなので、カーソル等に出す表示名は端末ごとに保存する
const NAME_KEY = "nyaru-board-name";
const COLORS = ["#e07070", "#70a0e0", "#7fb88a", "#e0b050", "#b080e0", "#50c0c0", "#e080b0", "#a0a0a0"];

export function getDisplayName(): string {
  return localStorage.getItem(NAME_KEY) || "名無しの探索者";
}

export function setDisplayName(name: string): void {
  localStorage.setItem(NAME_KEY, name);
}

export function colorFor(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}
