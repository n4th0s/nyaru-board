import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import * as Y from "yjs";
import { useSharedDoc, useYObserve } from "../collab.ts";
import { DEFAULT_SKILLS, STAT_LABELS, STATS, STATUSES, derived, type Stat } from "../coc6.ts";

type CharMap = Y.Map<unknown>;

function str(m: CharMap, key: string): string {
  const v = m.get(key);
  return v === undefined || v === null ? "" : String(v);
}
function num(m: CharMap, key: string): number {
  return Number(m.get(key)) || 0;
}

export function CharactersPage() {
  const shared = useSharedDoc("characters");
  const chars = shared?.doc.getArray<CharMap>("characters");
  useYObserve(chars);
  const { charId } = useParams();
  const navigate = useNavigate();
  const [showTrash, setShowTrash] = useState(false);

  if (!shared?.synced || !chars) return <div className="center">接続中…</div>;

  const all = chars.toArray();
  const active = all.filter((c) => !c.get("deleted"));
  const trashed = all.filter((c) => c.get("deleted"));
  const selected = active.find((c) => c.get("id") === charId);

  // プレイヤーごとにまとめる（未入力は「未設定」）
  const groups = new Map<string, CharMap[]>();
  for (const c of active) {
    const player = str(c, "player") || "プレイヤー未設定";
    groups.set(player, [...(groups.get(player) ?? []), c]);
  }

  function addCharacter(player = "") {
    const m = new Y.Map<unknown>();
    const id = crypto.randomUUID();
    shared!.doc.transact(() => {
      chars!.push([m]);
      m.set("id", id);
      m.set("player", player);
      m.set("name", "");
      m.set("status", "現役");
      const skills = new Y.Array<Y.Map<unknown>>();
      m.set("skills", skills);
      skills.push(DEFAULT_SKILLS.map(([name, value]) => new Y.Map<unknown>([["name", name], ["value", value], ["base", value]])));
    });
    navigate(`/characters/${id}`);
  }

  return (
    <div className="characters">
      <div className="characters-list">
        <div className="toolbar">
          <button onClick={() => addCharacter()}>＋ キャラクタを追加</button>
          {trashed.length > 0 && (
            <button className="link-button" onClick={() => setShowTrash(!showTrash)}>
              ゴミ箱（{trashed.length}）
            </button>
          )}
        </div>
        {showTrash && (
          <ul className="trash-list">
            {trashed.map((c) => (
              <li key={str(c, "id")}>
                {str(c, "name")}（{str(c, "player") || "プレイヤー未設定"}）
                <button onClick={() => c.delete("deleted")}>戻す</button>
              </li>
            ))}
          </ul>
        )}
        {[...groups.entries()].map(([player, list]) => (
          <section key={player} className="player-group">
            <h2>
              {player}
              <button className="link-button" onClick={() => addCharacter(player === "プレイヤー未設定" ? "" : player)}>
                ＋追加
              </button>
            </h2>
            <div className="char-cards">
              {list.map((c) => (
                <CharCard key={str(c, "id")} c={c} active={c === selected} onClick={() => navigate(`/characters/${str(c, "id")}`)} />
              ))}
            </div>
          </section>
        ))}
        {active.length === 0 && <p className="muted">まだキャラクタがいません。</p>}
      </div>
      {selected && <CharSheet key={str(selected, "id")} c={selected} onClose={() => navigate("/characters")} />}
    </div>
  );
}

function CharCard({ c, active, onClick }: { c: CharMap; active: boolean; onClick: () => void }) {
  const d = derived(Object.fromEntries(STATS.map((s) => [s, num(c, s)])));
  const status = str(c, "status") || "現役";
  const val = (key: string, max: number) => (c.has(key) ? num(c, key) : max);
  return (
    <button className={`char-card${active ? " active" : ""}${status === "ロスト" ? " lost" : ""}`} onClick={onClick}>
      <div className="char-card-head">
        <strong>{str(c, "name") || "名無し"}</strong>
        <span className={`status status-${status}`}>{status}</span>
      </div>
      <div className="muted">{str(c, "job") || "職業未設定"}</div>
      <div className="char-card-bars">
        <span>HP {val("curHp", d.hp)}/{d.hp}</span>
        <span>MP {val("curMp", d.mp)}/{d.mp}</span>
        <span>SAN {val("curSan", d.san)}</span>
      </div>
    </button>
  );
}

function TextField({ c, k, label, multiline, type }: { c: CharMap; k: string; label: string; multiline?: boolean; type?: string }) {
  const value = str(c, k);
  const set = (v: string) => c.set(k, type === "number" ? (v === "" ? null : Number(v)) : v);
  return (
    <label className={`field${multiline ? " wide" : ""}`}>
      <span>{label}</span>
      {multiline ? (
        <textarea value={value} onChange={(e) => set(e.target.value)} rows={5} />
      ) : (
        <input value={value} type={type} onChange={(e) => set(e.target.value)} />
      )}
    </label>
  );
}

function CharSheet({ c, onClose }: { c: CharMap; onClose: () => void }) {
  useYObserve(c);
  const stats = Object.fromEntries(STATS.map((s) => [s, num(c, s)])) as Record<Stat, number>;
  const d = derived(stats);
  const skills = c.get("skills") as Y.Array<Y.Map<unknown>> | undefined;
  const [skillFilter, setSkillFilter] = useState("");
  const [onlyRaised, setOnlyRaised] = useState(false);

  // 回避と母国語は能力値から初期値が決まる
  const baseOf = (s: Y.Map<unknown>) => {
    const name = String(s.get("name"));
    if (name === "回避") return stats.DEX * 2;
    if (name === "母国語") return stats.EDU * 5;
    return Number(s.get("base")) || 0;
  };

  const skillRows = skills?.toArray() ?? [];
  const filtered = skillRows.filter((s) => {
    const name = String(s.get("name") ?? "");
    if (skillFilter && !name.includes(skillFilter)) return false;
    if (onlyRaised) {
      const v = s.get("value");
      return v !== null && v !== undefined && Number(v) !== baseOf(s);
    }
    return true;
  });

  const current = (key: string, max: number) => (c.has(key) && c.get(key) !== null ? num(c, key) : max);
  const setCurrent = (key: string, v: string) => c.set(key, v === "" ? null : Number(v));

  return (
    <aside className="char-sheet">
      <div className="sheet-head">
        <h2>{str(c, "name") || "名無し"}</h2>
        <div className="sheet-actions">
          <button
            onClick={() => {
              if (confirm(`「${str(c, "name")}」をゴミ箱に移しますか？`)) {
                c.set("deleted", true);
                onClose();
              }
            }}
          >
            ゴミ箱へ
          </button>
          <button onClick={onClose}>閉じる</button>
        </div>
      </div>

      <section className="sheet-section grid">
        <TextField c={c} k="name" label="名前" />
        <TextField c={c} k="player" label="プレイヤー" />
        <TextField c={c} k="job" label="職業" />
        <TextField c={c} k="age" label="年齢" />
        <TextField c={c} k="sex" label="性別" />
        <label className="field">
          <span>状態</span>
          <select value={str(c, "status") || "現役"} onChange={(e) => c.set("status", e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="sheet-section">
        <h3>現在値</h3>
        <div className="grid">
          <label className="field">
            <span>HP（最大 {d.hp}）</span>
            <input type="number" value={current("curHp", d.hp)} onChange={(e) => setCurrent("curHp", e.target.value)} />
          </label>
          <label className="field">
            <span>MP（最大 {d.mp}）</span>
            <input type="number" value={current("curMp", d.mp)} onChange={(e) => setCurrent("curMp", e.target.value)} />
          </label>
          <label className="field">
            <span>SAN（初期 {d.san}／最大 {99 - num(c, "cthulhuSkill")}）</span>
            <input type="number" value={current("curSan", d.san)} onChange={(e) => setCurrent("curSan", e.target.value)} />
          </label>
        </div>
      </section>

      <section className="sheet-section">
        <h3>能力値</h3>
        <div className="grid stats">
          {STATS.map((s) => (
            <TextField key={s} c={c} k={s} label={STAT_LABELS[s]} type="number" />
          ))}
        </div>
        <div className="derived">
          <span>幸運 {d.luck}</span>
          <span>アイデア {d.idea}</span>
          <span>知識 {d.know}</span>
          <span>DB {d.db}</span>
          <span>職業P {d.jobPoints}</span>
          <span>趣味P {d.hobbyPoints}</span>
        </div>
      </section>

      <section className="sheet-section">
        <h3>技能</h3>
        <div className="toolbar">
          <input placeholder="技能を検索" value={skillFilter} onChange={(e) => setSkillFilter(e.target.value)} />
          <label className="checkbox">
            <input type="checkbox" checked={onlyRaised} onChange={(e) => setOnlyRaised(e.target.checked)} />
            初期値から変えたものだけ
          </label>
        </div>
        <table className="skills">
          <thead>
            <tr>
              <th>技能</th>
              <th>初期値</th>
              <th>現在値</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <SkillRow key={skillRows.indexOf(s)} s={s} base={baseOf(s)} onDelete={() => skills?.delete(skillRows.indexOf(s), 1)} onChange={(name, v) => name === "クトゥルフ神話" && c.set("cthulhuSkill", v)} />
            ))}
          </tbody>
        </table>
        <button
          onClick={() => {
            const name = prompt("技能名（例: 芸術（絵画）、ほかの言語（英語））")?.trim();
            if (name) skills?.push([new Y.Map<unknown>([["name", name], ["value", 0], ["base", 0]])]);
          }}
        >
          ＋ 技能を追加
        </button>
      </section>

      <section className="sheet-section grid">
        <TextField c={c} k="weapons" label="武器" multiline />
        <TextField c={c} k="items" label="所持品" multiline />
        <TextField c={c} k="background" label="経歴・人物" multiline />
        <TextField c={c} k="memo" label="メモ（シナリオ中の出来事、後遺症など）" multiline />
      </section>
    </aside>
  );
}

function SkillRow({ s, base, onDelete, onChange }: { s: Y.Map<unknown>; base: number; onDelete: () => void; onChange: (name: string, v: number) => void }) {
  useYObserve(s);
  const name = String(s.get("name") ?? "");
  const raw = s.get("value");
  const value = raw === null || raw === undefined || (Number(raw) === 0 && base > 0 && (name === "回避" || name === "母国語")) ? base : Number(raw);
  const raised = value !== base;
  return (
    <tr className={raised ? "raised" : undefined}>
      <td>{name}</td>
      <td className="muted">{base}</td>
      <td>
        <input
          type="number"
          value={value}
          onChange={(e) => {
            const v = Number(e.target.value) || 0;
            s.set("value", v);
            onChange(name, v);
          }}
        />
      </td>
      <td>
        <button className="link-button" title="技能を削除" onClick={() => confirm(`「${name}」を削除しますか？`) && onDelete()}>
          ×
        </button>
      </td>
    </tr>
  );
}
