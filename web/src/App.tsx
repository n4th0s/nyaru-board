import { lazy, Suspense, useState } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router";
import { useAuth } from "./auth.tsx";
import { UserMenu } from "./UserMenu.tsx";
import { BoardsPage } from "./pages/BoardsPage.tsx";
import { CharactersPage } from "./pages/CharactersPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { RelationsPage } from "./pages/RelationsPage.tsx";

// 3D表示と物理演算は大きいので、ダイスを開いたときに初めて読み込む
const DicePanel = lazy(() => import("./dice/DicePanel.tsx"));

export function App() {
  const [diceOpen, setDiceOpen] = useState(false);
  const { user, token, checking } = useAuth();

  if (checking) return <div className="center">読み込み中…</div>;
  if (!token || !user) return <LoginPage />;

  return (
    <div className="layout">
      <header className="header">
        <span className="logo">ニャル様鯖</span>
        <nav className="tabs">
          <NavLink to="/boards">ボード</NavLink>
          <NavLink to="/relations">相関図</NavLink>
          <NavLink to="/characters">キャラ</NavLink>
        </nav>
        <button className="dice-toggle" aria-pressed={diceOpen} onClick={() => setDiceOpen(!diceOpen)}>
          🎲<span> ダイス</span>
        </button>
        <UserMenu />
      </header>
      <main className="main">
        <Routes>
          <Route path="/boards/:boardId?" element={<BoardsPage />} />
          <Route path="/relations" element={<RelationsPage />} />
          <Route path="/characters/:charId?" element={<CharactersPage />} />
          <Route path="*" element={<Navigate to="/boards" replace />} />
        </Routes>
      </main>
      {diceOpen && (
        <Suspense fallback={<div className="dice-panel dice-loading">ダイスを準備中…</div>}>
          <DicePanel onClose={() => setDiceOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
