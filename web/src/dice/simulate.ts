import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { diceFor, readTop, SOLIDS, toValues, type Kind, type Quat, type ShapeName, type Vec3 } from "./shapes.ts";

// 出目は乱数で決めず、投げたダイスを物理演算で転がし、止まったときに上を向いた面を読む。
// 乱数を使うのは「手の中でどちらを向いていたか・どう回ったか」だけ。
// 同じ Throw からは必ず同じ転がり方になるので、他の人の画面でも同じ様子を再現できる。

/** 投げ方。位置と速さはトレイ上の座標 */
export type Throw = { seed: number; x: number; z: number; vx: number; vz: number };
export type Pose = { p: Vec3; q: Quat };
export type Roll = { frames: Pose[][]; values: number[]; clean: boolean };

export const TRAY = { halfX: 8, halfZ: 6 };
export const FPS = 60;
const MAX_FRAMES = FPS * 8;

let ready: Promise<void> | undefined;
export function loadPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

/** 個数が少ないときは大きく見せる */
export function dieScale(diceCount: number): number {
  return diceCount <= 2 ? 1.5 : diceCount <= 6 ? 1.25 : diceCount <= 10 ? 1 : 0.85;
}

/** 手の中にまとめたときの、中心からの位置 */
export function clusterOffset(i: number, total: number): Vec3 {
  const spacing = 2.7 * dieScale(total);
  const perRow = total <= 2 ? total : total <= 4 ? 2 : 3;
  const layer = perRow <= 2 && total <= 2 ? total : perRow * perRow;
  const n = i % layer;
  const rows = Math.min(perRow, Math.ceil(Math.min(total, layer) / perRow));
  return [
    ((n % perRow) - (perRow - 1) / 2) * spacing,
    Math.floor(i / layer) * spacing,
    (Math.floor(n / perRow) - (rows - 1) / 2) * spacing,
  ];
}

export function clampToTray(x: number, z: number, total: number): { x: number; z: number } {
  let mx = 0;
  let mz = 0;
  for (let i = 0; i < total; i++) {
    const [ox, , oz] = clusterOffset(i, total);
    mx = Math.max(mx, Math.abs(ox));
    mz = Math.max(mz, Math.abs(oz));
  }
  const r = 1.45 * dieScale(total);
  const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
  return { x: clamp(x, TRAY.halfX - r - mx), z: clamp(z, TRAY.halfZ - r - mz) };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 偏りのない向き（4次元の球の中から選んで正規化する） */
function randomQuat(rand: () => number): Quat {
  for (;;) {
    const q: Quat = [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1];
    const len = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
    if (len > 1 || len < 0.01) continue;
    const s = Math.sqrt(len);
    return [q[0] / s, q[1] / s, q[2] / s, q[3] / s];
  }
}

function hull(shape: ShapeName, scale: number): RAPIER.ColliderDesc {
  const points = new Float32Array(SOLIDS[shape].vertices.flat().map((n) => n * scale));
  const desc = RAPIER.ColliderDesc.convexHull(points);
  if (!desc) throw new Error(`convex hull failed: ${shape}`);
  return desc;
}

export function simulate(kind: Kind, count: number, t: Throw): Roll {
  const dice = diceFor(kind, count);
  const scale = dieScale(dice.length);
  const rand = mulberry32(t.seed);
  const spread = (n: number) => (rand() * 2 - 1) * n;

  const world = new RAPIER.World({ x: 0, y: -70, z: 0 });
  world.timestep = 1 / FPS;
  world.integrationParameters.numSolverIterations = 8;
  try {
    const { cuboid } = RAPIER.ColliderDesc;
    const { Max, Min } = RAPIER.CoefficientCombineRule;
    world.createCollider(
      cuboid(30, 2, 30).setTranslation(0, -2, 0).setFriction(0.6).setFrictionCombineRule(Max).setRestitution(0.35),
    );
    // 壁は滑りやすくして、寄りかかったまま止まりにくくする
    const wall = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
      world.createCollider(
        cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0).setFrictionCombineRule(Min).setRestitution(0.35),
      );
    wall(2, 60, 30, TRAY.halfX + 2, 0, 0);
    wall(2, 60, 30, -TRAY.halfX - 2, 0, 0);
    wall(30, 60, 2, 0, 0, TRAY.halfZ + 2);
    wall(30, 60, 2, 0, 0, -TRAY.halfZ - 2);

    const start = clampToTray(t.x, t.z, dice.length);
    const bodies = dice.map((die, i) => {
      const [ox, oy, oz] = clusterOffset(i, dice.length);
      const [x, y, z, w] = randomQuat(rand);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(start.x + ox, 3 * scale + oy, start.z + oz)
          .setRotation({ x, y, z, w })
          .setLinvel(t.vx + spread(3), spread(3), t.vz + spread(3))
          .setAngvel({ x: spread(18), y: spread(18), z: spread(18) })
          .setCcdEnabled(true),
      );
      world.createCollider(hull(die.shape, scale).setFriction(0.1).setRestitution(0.35), body);
      return body;
    });

    const record = (): Pose[] =>
      bodies.map((b) => {
        const p = b.translation();
        const q = b.rotation();
        return { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] };
      });
    const frames = [record()];
    let still = 0;
    let clean = false;
    while (frames.length < MAX_FRAMES) {
      world.step();
      frames.push(record());
      const moving = bodies.some((b) => {
        const v = b.linvel();
        const a = b.angvel();
        return v.x * v.x + v.y * v.y + v.z * v.z > 0.02 || a.x * a.x + a.y * a.y + a.z * a.z > 0.02;
      });
      still = moving ? 0 : still + 1;
      if (still < 12) continue;
      const tilted = bodies.filter((_, i) => {
        const { p, q } = frames[frames.length - 1][i];
        return p[1] > 1.6 * scale || readTop(dice[i].shape, q).flat < 0.995;
      });
      clean = tilted.length === 0;
      if (clean) break;
      // 重なったり寄りかかったりして目が読めないダイスだけ、もう一度はね上げて転がす
      for (const b of tilted) {
        const p = b.translation();
        b.setLinvel({ x: spread(9) - p.x, y: 20 + rand() * 8, z: spread(9) - p.z }, true);
        b.setAngvel({ x: spread(18), y: spread(18), z: spread(18) }, true);
      }
      still = 0;
    }

    const tops = frames[frames.length - 1].map((pose, i) => readTop(dice[i].shape, pose.q));
    return {
      frames,
      values: toValues(dice, tops.map((top) => top.label)),
      clean,
    };
  } finally {
    world.free();
  }
}

/**
 * ダイスを投げる。時間内にきれいに止まらなかったときは、卓上と同じく振り直す
 * （振り直しの判定は出目と無関係なので、出目は偏らない）。
 */
export function throwDice(kind: Kind, count: number, hand: Omit<Throw, "seed">): { throw: Throw; roll: Roll } {
  for (let attempt = 0; ; attempt++) {
    const t = { ...hand, seed: crypto.getRandomValues(new Uint32Array(1))[0] };
    const roll = simulate(kind, count, t);
    if (roll.clean || attempt >= 10) return { throw: t, roll };
  }
}

const SPEED = { min: 16, max: 45 };

/** 指を離したときの速さから投げ方を決める。ほとんど動いていなければ適当な向きに投げる */
export function handFrom(x: number, z: number, vx: number, vz: number): Omit<Throw, "seed"> {
  const speed = Math.sqrt(vx * vx + vz * vz);
  if (speed < 2) return randomHand(x, z);
  const k = Math.max(SPEED.min, Math.min(SPEED.max, speed)) / speed;
  return { x, z, vx: vx * k, vz: vz * k };
}

export function randomHand(x = (Math.random() * 2 - 1) * 4, z = TRAY.halfZ): Omit<Throw, "seed"> {
  const angle = (Math.random() - 0.5) * 1.6;
  const speed = 22 + Math.random() * 14;
  return { x, z, vx: Math.sin(angle) * speed, vz: -Math.cos(angle) * speed };
}
