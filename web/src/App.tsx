import { Navigate, NavLink, Route, Routes } from "react-router";
import { useAuth } from "./auth.tsx";
import { UserMenu } from "./UserMenu.tsx";
import { BoardsPage } from "./pages/BoardsPage.tsx";
import { CharactersPage } from "./pages/CharactersPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { RelationsPage } from "./pages/RelationsPage.tsx";

export function App() {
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
    </div>
  );
}
