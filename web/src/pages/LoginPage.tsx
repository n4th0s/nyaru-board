import { useState, type FormEvent } from "react";
import { useAuth } from "../auth.tsx";
import { getDisplayName, setDisplayName } from "../identity.ts";

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [displayName, setName] = useState(() => localStorage.getItem("nyaru-board-name") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (displayName.trim()) setDisplayName(displayName.trim());
    setBusy(true);
    setError(await login(username, password));
    setBusy(false);
  }

  return (
    <div className="center">
      <form className="login-card" onSubmit={onSubmit}>
        <h1>ニャル様鯖</h1>
        <label>
          ユーザ名
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </label>
        <label>
          パスワード
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            autoFocus
          />
        </label>
        <label>
          表示名（カーソルに表示されます）
          <input value={displayName} onChange={(e) => setName(e.target.value)} placeholder={getDisplayName()} />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? "ログイン中…" : "ログイン"}
        </button>
      </form>
    </div>
  );
}
