import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type * as Y from "yjs";
import { useSharedDoc, useYObserve } from "../collab.ts";
import { colorFor, getDisplayName } from "../identity.ts";
import { DiceScene } from "./scene.ts";
import { KINDS, MAX_COUNT, type Kind } from "./shapes.ts";
import { FPS, handFrom, loadPhysics, randomHand, simulate, throwDice, type Pose, type Throw } from "./simulate.ts";

/** 全員で共有する、振った記録。throw から転がる様子を再現できる */
type Entry = { id: string; name: string; at: number; kind: Kind; count: number; throw: Throw; values: number[] };

const LOG_LIMIT = 100;
const LOG_SHOWN = 30;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** D100 は技能判定に使うので合計せず、1つずつ並べる */
function headline(e: Entry): string {
  return e.kind === "D100" ? e.values.join(" / ") : String(sum(e.values));
}
function breakdown(e: Entry): string {
  return e.kind !== "D100" && e.count > 1 ? e.values.join(" + ") : "";
}

export default function DicePanel({ onClose }: { onClose: () => void }) {
  const shared = useSharedDoc("dice");
  const rolls = shared?.synced ? shared.doc.getArray<Entry>("rolls") : undefined;
  useYObserve(rolls);

  const [kind, setKind] = useState<Kind>("D100");
  const [count, setCount] = useState(1);
  const [physics, setPhysics] = useState<"loading" | "ready" | "failed">("loading");
  const [noGraphics, setNoGraphics] = useState(false);
  const [rolling, setRolling] = useState<Entry | null>(null);
  const [result, setResult] = useState<Entry | null>(null);
  const [holding, setHolding] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<DiceScene | null>(null);
  const frameRef = useRef(0);
  const rollingRef = useRef(false);
  const grab = useRef<{ x: number; z: number; since: number; trail: { x: number; z: number; t: number }[] } | null>(null);

  useEffect(() => {
    loadPhysics().then(() => setPhysics("ready"), () => setPhysics("failed"));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let scene: DiceScene;
    try {
      scene = new DiceScene(canvas);
    } catch {
      setNoGraphics(true);
      return;
    }
    sceneRef.current = scene;
    const observer = new ResizeObserver(() => scene.resize(canvas.clientWidth, canvas.clientHeight));
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frameRef.current);
      rollingRef.current = false;
      observer.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  const inHand = !result && !rolling;
  // 種類や個数を選び直したら、その分のダイスを手に取る
  useEffect(() => {
    if (!inHand) return;
    sceneRef.current?.setDice(kind, count, colorFor(getDisplayName()));
    sceneRef.current?.hold(0, 0, 0);
  }, [kind, count, inHand]);

  const play = useCallback((entry: Entry, frames: Pose[][]) => {
    cancelAnimationFrame(frameRef.current);
    const scene = sceneRef.current;
    const finish = () => {
      scene?.setPoses(frames[frames.length - 1]);
      rollingRef.current = false;
      setRolling(null);
      setResult(entry);
    };
    scene?.setDice(entry.kind, entry.count, colorFor(entry.name));
    if (!scene || matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
    rollingRef.current = true;
    setRolling(entry);
    const started = performance.now();
    const tick = (now: number) => {
      const i = Math.floor((Math.max(0, now - started) / 1000) * FPS);
      if (i >= frames.length - 1) return finish();
      scene.setPoses(frames[i]);
      frameRef.current = requestAnimationFrame(tick);
    };
    tick(started);
  }, []);

  // 他の人が振ったら、同じ転がり方をこの画面でも見せる（自分が振っている最中は履歴に出すだけ）
  useEffect(() => {
    if (!rolls || physics !== "ready") return;
    const onRoll = (e: Y.YArrayEvent<Entry>, tr: Y.Transaction) => {
      if (tr.local || rollingRef.current || grab.current) return;
      const added = e.changes.delta.flatMap((d) => (Array.isArray(d.insert) ? (d.insert as Entry[]) : []));
      // 再接続でまとめて届いた分は再生しない
      if (added.length === 1) play(added[0], simulate(added[0].kind, added[0].count, added[0].throw).frames);
    };
    rolls.observe(onRoll);
    return () => rolls.unobserve(onRoll);
  }, [rolls, physics, play]);

  function choose(nextKind: Kind, nextCount: number) {
    setKind(nextKind);
    setCount(nextCount);
    setResult(null);
  }

  const canThrow = !!rolls && physics === "ready" && !rolling;

  function roll(hand: Omit<Throw, "seed">) {
    if (!canThrow || !rolls) return;
    const { throw: thrown, roll: outcome } = throwDice(kind, count, hand);
    const entry: Entry = {
      id: crypto.randomUUID(),
      name: getDisplayName(),
      at: Date.now(),
      kind,
      count,
      throw: thrown,
      values: outcome.values,
    };
    shared!.doc.transact(() => {
      rolls.push([entry]);
      if (rolls.length > LOG_LIMIT) rolls.delete(0, rolls.length - LOG_LIMIT);
    });
    play(entry, outcome.frames);
  }

  function trayPoint(e: PointerEvent): { x: number; z: number } {
    const r = canvasRef.current!.getBoundingClientRect();
    return sceneRef.current!.toTray((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  }

  function onGrab(e: PointerEvent<HTMLDivElement>) {
    const scene = sceneRef.current;
    if (!canThrow || !scene || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = trayPoint(e);
    const now = performance.now();
    grab.current = { ...p, since: now, trail: [{ ...p, t: now }] };
    setHolding(true);
    // 直前に他の人が振ったダイスが出ていることがあるので、自分のダイスに持ち替える
    scene.setDice(kind, count, colorFor(getDisplayName()));
    const shake = (t: number) => {
      if (!grab.current) return;
      scene.hold(grab.current.x, grab.current.z, Math.max(0.001, (t - grab.current.since) / 1000));
      frameRef.current = requestAnimationFrame(shake);
    };
    shake(now);
  }

  function onDrag(e: PointerEvent) {
    const g = grab.current;
    if (!g) return;
    const p = trayPoint(e);
    const t = performance.now();
    g.x = p.x;
    g.z = p.z;
    g.trail = [...g.trail.filter((q) => t - q.t < 100), { ...p, t }];
  }

  function onRelease(e: PointerEvent, cancelled = false) {
    const g = grab.current;
    if (!g) return;
    grab.current = null;
    setHolding(false);
    cancelAnimationFrame(frameRef.current);
    if (cancelled) {
      sceneRef.current?.hold(0, 0, 0);
      return;
    }
    const p = trayPoint(e);
    const now = performance.now();
    // 離す直前 0.1 秒の動きを投げる速さにする
    const from = g.trail.find((q) => now - q.t < 100);
    const dt = from ? Math.max(0.016, (now - from.t) / 1000) : 1;
    roll(handFrom(p.x, p.z, from ? (p.x - from.x) / dt : 0, from ? (p.z - from.z) / dt : 0));
  }

  // 見出しをつかんでパネルを動かす（PCのみ。スマホでは下端に固定）
  function onMoveStart(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest("button")) return;
    const head = e.currentTarget;
    const box = panelRef.current!.getBoundingClientRect();
    const dx = e.clientX - box.left;
    const dy = e.clientY - box.top;
    head.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) =>
      setPosition({
        left: Math.max(0, Math.min(innerWidth - box.width, ev.clientX - dx)),
        top: Math.max(44, Math.min(innerHeight - 60, ev.clientY - dy)),
      });
    const end = () => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", end);
      head.removeEventListener("pointercancel", end);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", end);
    head.addEventListener("pointercancel", end);
  }

  const status =
    physics === "failed"
      ? "ダイスを読み込めませんでした。ページを再読み込みしてください"
      : !rolls || physics === "loading"
        ? "準備中…"
        : rolling
          ? `${rolling.name} が ${rolling.count}${rolling.kind} を振っています…`
          : null;
  // 転がっている間は、履歴に先に答えが出ないように隠す
  const log = (rolls?.toArray() ?? []).filter((e) => e.id !== rolling?.id).reverse().slice(0, LOG_SHOWN);

  return (
    <div
      className="dice-panel"
      ref={panelRef}
      role="region"
      aria-label="ダイス"
      style={position ? { ...position, right: "auto", bottom: "auto" } : undefined}
    >
      <div className="dice-head" onPointerDown={onMoveStart}>
        <strong>ダイス</strong>
        <button onClick={onClose} aria-label="ダイスを閉じる">
          ×
        </button>
      </div>
      <div
        className={`dice-tray${holding ? " holding" : ""}`}
        onPointerDown={onGrab}
        onPointerMove={onDrag}
        onPointerUp={onRelease}
        onPointerCancel={(e) => onRelease(e, true)}
      >
        <canvas ref={canvasRef} />
        {noGraphics ? (
          <div className="dice-hint">この端末では3D表示が使えないため、結果だけ表示します</div>
        ) : (
          !rolling && !holding && !result && <div className="dice-hint">つかんで投げるか、「振る」を押してください</div>
        )}
      </div>
      <div className="dice-body">
        <div className="dice-result" aria-live="polite">
          {status ? (
            <span className="muted">{status}</span>
          ) : result ? (
            <>
              <span className="muted">
                {result.name}：{result.count}
                {result.kind}
              </span>
              <strong className={result.kind === "D100" && result.count > 4 ? "many" : undefined}>{headline(result)}</strong>
              {breakdown(result) && <span className="muted">{breakdown(result)}</span>}
            </>
          ) : (
            <span className="muted">
              {count}
              {kind}
            </span>
          )}
        </div>
        <div className="dice-kinds" role="group" aria-label="ダイスの種類">
          {KINDS.map((k) => (
            <button key={k} aria-pressed={k === kind} disabled={!!rolling} onClick={() => choose(k, count)}>
              {k}
            </button>
          ))}
        </div>
        <div className="dice-throw">
          <button className="step" aria-label="1個減らす" disabled={!!rolling || count <= 1} onClick={() => choose(kind, count - 1)}>
            −
          </button>
          <output aria-label="ダイスの数">{count}個</output>
          <button className="step" aria-label="1個増やす" disabled={!!rolling || count >= MAX_COUNT} onClick={() => choose(kind, count + 1)}>
            ＋
          </button>
          <button className="throw" disabled={!canThrow} onClick={() => roll(randomHand())}>
            振る
          </button>
        </div>
        {log.length > 0 && (
          <ul className="dice-log" aria-label="履歴">
            {log.map((e) => (
              <li key={e.id}>
                <span className="who" style={{ "--who": colorFor(e.name) } as CSSProperties}>
                  {e.name}
                </span>
                <span className="what">
                  {e.count}
                  {e.kind} → <strong>{headline(e)}</strong>
                  {breakdown(e) && <span className="muted">（{breakdown(e)}）</span>}
                </span>
                <span className="muted">
                  {new Date(e.at).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
