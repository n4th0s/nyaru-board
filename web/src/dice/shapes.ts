// ダイスの形と、各面にどの数字を割り当てるか

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // x, y, z, w

export const KINDS = ["D100", "D8", "D6", "D4", "D3"] as const;
export type Kind = (typeof KINDS)[number];
export const MAX_COUNT = 10;

export type ShapeName = "d4" | "d6" | "d8" | "d10";
/** 実際に転がす1個のダイス。unit は「何個目のダイスか」（D100 は2個で1組） */
export type Die = { shape: ShapeName; role: "plain" | "d3" | "tens" | "ones"; unit: number };

export function diceFor(kind: Kind, count: number): Die[] {
  return Array.from({ length: count }, (_, unit): Die[] => {
    if (kind === "D100") return [{ shape: "d10", role: "tens", unit }, { shape: "d10", role: "ones", unit }];
    if (kind === "D3") return [{ shape: "d6", role: "d3", unit }];
    return [{ shape: kind === "D8" ? "d8" : kind === "D6" ? "d6" : "d4", role: "plain", unit }];
  }).flat();
}

/** D3 は6面体に 1〜3 を2面ずつ、D100 の十の位は 00〜90 を振る */
export function faceText(die: Die, label: number): string {
  if (die.role === "d3") return String(d3Value(label));
  if (die.role === "tens") return `${label}0`;
  return String(label);
}

function d3Value(label: number): number {
  return Math.min(label, 7 - label);
}

/** 止まったダイスの面の番号から、1個（D100 は1組）ごとの出目を求める */
export function toValues(dice: Die[], labels: number[]): number[] {
  const values: number[] = [];
  dice.forEach((die, i) => {
    const n = die.role === "d3" ? d3Value(labels[i]) : die.role === "tens" ? labels[i] * 10 : labels[i];
    values[die.unit] = (values[die.unit] ?? 0) + n;
  });
  // 00 と 0 の組み合わせは 100
  return dice[0]?.role === "tens" ? values.map((v) => v || 100) : values;
}

export type Face = { normal: Vec3; center: Vec3; loop: Vec3[]; label: number };
export type Solid = {
  vertices: Vec3[];
  faces: Face[];
  /** この向きが真上に来たら、その label の目が出たことになる */
  ups: { dir: Vec3; label: number }[];
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const normalize = (a: Vec3): Vec3 => scale(a, 1 / Math.sqrt(dot(a, a)));

/** 凸多面体の頂点から面を求める（頂点が少ないので総当たり） */
function findFaces(vertices: Vec3[]): Omit<Face, "label">[] {
  const faces: Omit<Face, "label">[] = [];
  const n = vertices.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        const c = cross(sub(vertices[j], vertices[i]), sub(vertices[k], vertices[i]));
        if (dot(c, c) < 1e-6) continue;
        let normal = normalize(c);
        if (dot(normal, vertices[i]) < 0) normal = scale(normal, -1);
        const d = dot(normal, vertices[i]);
        if (vertices.some((v) => dot(normal, v) > d + 1e-3)) continue;
        if (faces.some((f) => dot(f.normal, normal) > 0.999)) continue;
        const on = vertices.filter((v) => dot(normal, v) > d - 1e-3);
        const center = scale(on.reduce<Vec3>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]), 1 / on.length);
        const x = normalize(sub(on[0], center));
        const y = cross(normal, x);
        const angle = (v: Vec3) => Math.atan2(dot(sub(v, center), y), dot(sub(v, center), x));
        const loop = on.map((v) => ({ v, a: v === on[0] ? 0 : (angle(v) + Math.PI * 2) % (Math.PI * 2) }));
        faces.push({ normal, center, loop: loop.sort((p, q) => p.a - q.a).map((p) => p.v) });
      }
  return faces;
}

/** 向かい合う面の合計が sum になるように番号を振る（市販のダイスと同じ） */
function solid(vertices: Vec3[], sum: number, first: number): Solid {
  const found = findFaces(vertices);
  const labels = new Map<number, number>();
  let next = first;
  found.forEach((f, i) => {
    if (labels.has(i)) return;
    const opposite = found.findIndex((g) => dot(f.normal, g.normal) < -0.999);
    // 大きい数字が片側に固まらないよう、交互に入れ替える
    const swap = (next - first) % 2 === 1;
    labels.set(i, swap ? sum - next : next);
    labels.set(opposite, swap ? next : sum - next);
    next++;
  });
  const faces = found.map((f, i) => ({ ...f, label: labels.get(i)! }));
  return { vertices, faces, ups: faces.map((f) => ({ dir: f.normal, label: f.label })) };
}

function d4(): Solid {
  const vertices = ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as Vec3[]).map((v) => scale(v, 0.82));
  return {
    vertices,
    faces: findFaces(vertices).map((f) => ({ ...f, label: 0 })),
    // 4面ダイスは真上に来た頂点の数字を読む
    ups: vertices.map((v, i) => ({ dir: normalize(v), label: i + 1 })),
  };
}

function d10(): Solid {
  const r = 1.2;
  const c = 0.809017; // cos36°
  const h = (r * (1 - c)) / (1 + c); // 凧形の4頂点が同じ平面に乗る高さ
  // 三角関数は環境で末尾の桁が違うことがあるので丸めておく
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  const ring = Array.from({ length: 10 }, (_, i): Vec3 => {
    const a = (i * Math.PI) / 5;
    return [round(r * Math.cos(a)), round(i % 2 ? h : -h), round(r * Math.sin(a))];
  });
  // 先頭の頂点（とがった側）が、面の数字の上方向になる
  return solid([[0, r, 0], [0, -r, 0], ...ring], 9, 0);
}

const S = 0.85;
const O = 1.3;
export const SOLIDS: Record<ShapeName, Solid> = {
  d4: d4(),
  d6: solid([-S, S].flatMap((x) => [-S, S].flatMap((y) => [-S, S].map((z): Vec3 => [x, y, z]))), 7, 1),
  d8: solid([[O, 0, 0], [-O, 0, 0], [0, O, 0], [0, -O, 0], [0, 0, O], [0, 0, -O]], 9, 1),
  d10: d10(),
};

/** 今いちばん上を向いている目と、どれだけ真上か（1 なら完全に水平に止まっている） */
export function readTop(shape: ShapeName, [x, y, z, w]: Quat): { label: number; flat: number } {
  // ワールドの真上をダイス側の座標に直す
  const up: Vec3 = [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)];
  let best = { label: 0, flat: -1 };
  for (const u of SOLIDS[shape].ups) {
    const d = dot(u.dir, up);
    if (d > best.flat) best = { label: u.label, flat: d };
  }
  return best;
}
