import { useEffect, useRef, useState } from "react";
import { useAuth } from "./auth.tsx";
import { getDisplayName, setDisplayName, colorFor } from "./identity.ts";
import { useTheme } from "./theme.tsx";

/** 表示名・テーマ切り替え・ログアウトをまとめたメニュー */
export function UserMenu() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState(getDisplayName);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // ログイン画面で表示名が変わるので、ログイン後に読み直す
  useEffect(() => setName(getDisplayName()), [user]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as globalThis.Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function changeName() {
    setOpen(false);
    const next = prompt("表示名（他の人のカーソルに表示されます）", name)?.trim();
    if (!next) return;
    setDisplayName(next);
    setName(next);
    location.reload();
  }

  return (
    <div className="user-menu" ref={ref}>
      <button
        className="avatar"
        style={{ background: colorFor(name) }}
        onClick={() => setOpen(!open)}
        title={`${name}（メニュー）`}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {[...name][0]}
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-name">{name}</div>
          <button role="menuitem" onClick={changeName}>
            表示名を変更
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setTheme(theme === "dark" ? "light" : "dark");
              setOpen(false);
            }}
          >
            {theme === "dark" ? "☀ ライトモードにする" : "☾ ダークモードにする"}
          </button>
          <button role="menuitem" onClick={logout}>
            ログアウト
          </button>
        </div>
      )}
    </div>
  );
}
