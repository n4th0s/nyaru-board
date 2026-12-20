import { useState, type PointerEvent as ReactPointerEvent } from "react";

const MIN = 140;
const MAX = 640;

/** 左パネルの幅をドラッグで変えられるようにする。幅は端末ごとに保存 */
export function useResizableWidth(key: string, initial: number) {
  const [width, setWidth] = useState<number>(() => Number(localStorage.getItem(key)) || initial);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
    let latest = startWidth;
    const onMove = (ev: PointerEvent) => {
      latest = Math.min(MAX, Math.max(MIN, startWidth + ev.clientX - startX));
      setWidth(latest);
    };
    const onUp = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
      document.body.classList.remove("resizing");
      localStorage.setItem(key, String(latest));
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  }

  const splitter = (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      title="ドラッグで幅を変更"
      onPointerDown={onPointerDown}
    />
  );
  return { width, splitter };
}
