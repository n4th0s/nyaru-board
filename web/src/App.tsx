import { Navigate, NavLink, Route, Routes } from "react-router";
import { useEffect, useState } from "react";
import { useAuth } from "./auth.tsx";
import { getDisplayName, setDisplayName } from "./identity.ts";
import { useTheme } from "./theme.tsx";
import { BoardsPage } from "./pages/BoardsPage.tsx";
import { CharactersPage } from "./pages/CharactersPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { RelationsPage } from "./pages/RelationsPage.tsx";

export function App() {
  const { user, token, checking, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState(getDisplayName);
  // ログイン画面で表示名が変わるので、ログイン後に読み直す
  useEffect(() => setName(getDisplayName()), [user]);

  function changeName() {
    const next = prompt("表示名（他の人のカーソルに表示されます）", name)?.trim();
    if (!next) return;
    setDisplayName(next);
    setName(next);
    location.reload();
  }

  if (checking) return <div className="center">読み込み中…</div>;
  if (!token || !user) return <LoginPage />;

  return (
    <div className="layout">
      <header className="header">
        <h1 className="logo">ニャル様鯖</h1>
        <nav className="tabs">
          <NavLink to="/boards">ボード</NavLink>
          <NavLink to="/relations">NPC相関図</NavLink>
          <NavLink to="/characters">キャラクタ</NavLink>
        </nav>
        <button
          className="theme-toggle"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          title={theme === "dark" ? "ライトモードにする" : "ダークモードにする"}
        >
          {theme === "dark" ? "☀ ライト" : "☾ ダーク"}
        </button>
        <button className="link-button display-name" onClick={changeName} title="表示名を変更">
          {name}
        </button>
        <button className="link-button" onClick={logout}>
          ログアウト
        </button>
      </header>
      <main className="main">
        <Routes>
          <Route path="/boards/:boardId?" element={<BoardsPage />} />
          <Route path="/relations" element={<RelationsPage />} />
          <Route path="/characters/:charId?" element={<CharactersPage />} />
          <Route path="*" element={<Navigate to="/boards" replace />} />
        </Routes>
      </main>
    </div>
  );
}
