import { NavLink, useNavigate, useParams } from "react-router";
import * as Y from "yjs";
import { useSharedDoc, useYObserve } from "../collab.ts";
import { useResizableWidth } from "../Splitter.tsx";
import { MOBILE_QUERY, useMediaQuery } from "../useMediaQuery.ts";
import { useEffect, useState } from "react";
import { Whiteboard } from "./Whiteboard.tsx";

type BoardMeta = { id: string; title: string; deleted?: boolean };

export function BoardsPage() {
  const shared = useSharedDoc("boards-index");
  const boards = shared?.doc.getArray<Y.Map<unknown>>("boards");
  useYObserve(boards);
  const { boardId } = useParams();
  const navigate = useNavigate();
  const { width: sidebarWidth, splitter } = useResizableWidth("nyaru-board-sidebar-width", 260);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  // PCでは開閉状態を保存、スマホでは最初は閉じておく
  const [desktopOpen, setDesktopOpen] = useState(() => localStorage.getItem("nyaru-board-sidebar-open") !== "false");
  const [mobileOpen, setMobileOpen] = useState(!boardId);
  const sidebarOpen = isMobile ? mobileOpen : desktopOpen;
  function setSidebarOpen(open: boolean) {
    if (isMobile) setMobileOpen(open);
    else {
      setDesktopOpen(open);
      localStorage.setItem("nyaru-board-sidebar-open", String(open));
    }
  }
  // スマホでボードを選んだら一覧を閉じる
  useEffect(() => {
    if (isMobile && boardId) setMobileOpen(false);
  }, [boardId, isMobile]);

  if (!shared?.synced || !boards) return <div className="center">接続中…</div>;

  const list = boards.toArray().map((m) => ({ map: m, ...(m.toJSON() as BoardMeta) }));
  const active = list.filter((b) => !b.deleted);
  const trashed = list.filter((b) => b.deleted);
  const current = active.find((b) => b.id === boardId);

  function addBoard() {
    const m = new Y.Map<unknown>();
    const id = crypto.randomUUID();
    m.set("id", id);
    m.set("title", `ボード ${active.length + 1}`);
    boards!.push([m]);
    navigate(`/boards/${id}`);
  }

  function rename(map: Y.Map<unknown>, current: string) {
    const title = prompt("ボード名", current)?.trim();
    if (title) map.set("title", title);
  }

  function move(index: number, delta: number) {
    const from = list.indexOf(active[index]);
    const to = list.indexOf(active[index + delta]);
    if (from < 0 || to < 0) return;
    shared!.doc.transact(() => {
      const json = boards!.get(from).toJSON();
      boards!.delete(from, 1);
      const m = new Y.Map<unknown>(Object.entries(json));
      boards!.insert(to, [m]);
    });
  }

  return (
    <div className={`boards${isMobile ? " mobile" : ""}`}>
      {sidebarOpen && isMobile && <div className="backdrop" onClick={() => setSidebarOpen(false)} />}
      {sidebarOpen && (
      <aside className="sidebar" style={isMobile ? undefined : { width: sidebarWidth }}>
        <div className="sidebar-head">
          <button className="add-board" onClick={addBoard}>＋ ボードを追加</button>
          <button className="icon-button" title="一覧を隠す" onClick={() => setSidebarOpen(false)}>
            «
          </button>
        </div>
        <ul className="board-list">
          {active.map((b, i) => (
            <li key={b.id}>
              <NavLink to={`/boards/${b.id}`}>{b.title}</NavLink>
              <span className="row-actions">
                <button title="上へ" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button title="下へ" disabled={i === active.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button title="名前を変更" onClick={() => rename(b.map, b.title)}>✎</button>
                <button title="ゴミ箱へ" onClick={() => b.map.set("deleted", true)}>🗑</button>
              </span>
            </li>
          ))}
        </ul>
        {trashed.length > 0 && (
          <details className="trash">
            <summary>ゴミ箱（{trashed.length}）</summary>
            <ul className="board-list">
              {trashed.map((b) => (
                <li key={b.id}>
                  <span>{b.title}</span>
                  <button onClick={() => b.map.delete("deleted")}>戻す</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </aside>
      )}
      {sidebarOpen && !isMobile && splitter}
      <section className="board-area">
        {!sidebarOpen && (
          <button className="sidebar-open" title="ボード一覧を表示" onClick={() => setSidebarOpen(true)}>
            ☰ <span>{current?.title ?? "ボード一覧"}</span>
          </button>
        )}
        {current ? (
          <Whiteboard key={current.id} boardId={current.id} />
        ) : (
          <div className="placeholder">左の一覧からボードを選ぶか、追加してください。</div>
        )}
      </section>
    </div>
  );
}
