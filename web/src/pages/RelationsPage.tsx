import {
  Background,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChangeset,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useState } from "react";
import * as Y from "yjs";
import { useSharedDoc, useYObserve } from "../collab.ts";

const NPC_STATUSES = ["生存", "死亡", "行方不明", "不明", "敵対"] as const;
const COLORS = ["#4a5568", "#7a3e3e", "#3e5a7a", "#3e7a52", "#7a6a3e", "#5e3e7a"];

type NpcData = { name: string; affiliation: string; status: string; color: string; isPc: boolean };
type NpcNode = Node<NpcData, "npc">;

function NpcCard({ data, selected }: NodeProps<NpcNode>) {
  return (
    <div className={`npc-node${selected ? " selected" : ""} npc-${data.status}`} style={{ borderColor: data.color }}>
      <Handle type="source" position={Position.Top} id="t" />
      <Handle type="source" position={Position.Right} id="r" />
      <Handle type="source" position={Position.Bottom} id="b" />
      <Handle type="source" position={Position.Left} id="l" />
      <div className="npc-name" style={{ background: data.color }}>
        {data.isPc && <span className="pc-badge">PC</span>}
        {data.name || "名無し"}
      </div>
      {data.affiliation && <div className="npc-sub">{data.affiliation}</div>}
      {data.status && data.status !== "生存" && <div className="npc-sub npc-status">{data.status}</div>}
    </div>
  );
}

const nodeTypes = { npc: NpcCard };

export function RelationsPage() {
  const shared = useSharedDoc("relations");
  if (!shared?.synced) return <div className="center">接続中…</div>;
  return (
    <ReactFlowProvider>
      <RelationsCanvas doc={shared.doc} />
    </ReactFlowProvider>
  );
}

function RelationsCanvas({ doc }: { doc: Y.Doc }) {
  const yNodes = useMemo(() => doc.getMap<Y.Map<unknown>>("nodes"), [doc]);
  const yEdges = useMemo(() => doc.getMap<Y.Map<unknown>>("edges"), [doc]);
  useYObserve(yNodes);
  useYObserve(yEdges);
  const flow = useReactFlow();
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  // ドラッグ中だけは手元の位置を優先して表示を滑らかにする
  const [dragging, setDragging] = useState<Record<string, { x: number; y: number }>>({});

  const nodes: NpcNode[] = [...yNodes.entries()].map(([id, m]) => ({
    id,
    type: "npc",
    position: dragging[id] ?? { x: Number(m.get("x")) || 0, y: Number(m.get("y")) || 0 },
    selected: id === selectedNode,
    data: {
      name: String(m.get("name") ?? ""),
      affiliation: String(m.get("affiliation") ?? ""),
      status: String(m.get("status") ?? "生存"),
      color: String(m.get("color") ?? COLORS[0]),
      isPc: Boolean(m.get("isPc")),
    },
  }));

  const edges: Edge[] = [...yEdges.entries()]
    .filter(([, m]) => yNodes.has(String(m.get("source"))) && yNodes.has(String(m.get("target"))))
    .map(([id, m]) => {
      const directed = m.get("directed") !== false;
      return {
        id,
        source: String(m.get("source")),
        target: String(m.get("target")),
        sourceHandle: (m.get("sourceHandle") as string) ?? null,
        targetHandle: (m.get("targetHandle") as string) ?? null,
        label: String(m.get("label") ?? ""),
        selected: id === selectedEdge,
        markerEnd: directed ? { type: MarkerType.ArrowClosed, color: "#9aa0a6" } : undefined,
        style: { stroke: id === selectedEdge ? "#7fb88a" : "#9aa0a6", strokeWidth: 1.5 },
        labelStyle: { fill: "#e6e6e6", fontSize: 12 },
        labelBgStyle: { fill: "#1d2026" },
        labelBgPadding: [6, 3] as [number, number],
      };
    });

  // 選択中のものが他の人に消されたら選択を外す
  useEffect(() => {
    if (selectedNode && !yNodes.has(selectedNode)) setSelectedNode(null);
    if (selectedEdge && !yEdges.has(selectedEdge)) setSelectedEdge(null);
  });

  function onNodesChange(changes: NodeChangeset<NpcNode>) {
    doc.transact(() => {
      for (const ch of changes.getByType("position")) {
        if (!ch.position) {
          if (!ch.dragging) setDragging(({ [ch.id]: _, ...rest }) => rest);
          continue;
        }
        const pos = ch.position;
        if (ch.dragging) setDragging((d) => ({ ...d, [ch.id]: pos }));
        else setDragging(({ [ch.id]: _, ...rest }) => rest);
        const m = yNodes.get(ch.id);
        m?.set("x", Math.round(pos.x));
        m?.set("y", Math.round(pos.y));
      }
    });
  }

  function deleteNode(id: string) {
    doc.transact(() => {
      yNodes.delete(id);
      for (const [eid, e] of yEdges.entries()) {
        if (e.get("source") === id || e.get("target") === id) yEdges.delete(eid);
      }
    });
  }

  function addNode() {
    const id = crypto.randomUUID();
    const rect = document.querySelector(".relations")?.getBoundingClientRect();
    const center = flow.screenToFlowPosition({
      x: (rect?.left ?? 0) + (rect?.width ?? 800) / 2,
      y: (rect?.top ?? 0) + (rect?.height ?? 600) / 2,
    });
    const m = new Y.Map<unknown>();
    yNodes.set(id, m);
    doc.transact(() => {
      m.set("name", "");
      m.set("status", "生存");
      m.set("color", COLORS[0]);
      m.set("x", Math.round(center.x - 70 + (Math.random() - 0.5) * 80));
      m.set("y", Math.round(center.y - 25 + (Math.random() - 0.5) * 80));
    });
    setSelectedEdge(null);
    setSelectedNode(id);
  }

  function onConnect(c: Connection) {
    if (!c.source || !c.target || c.source === c.target) return;
    const id = crypto.randomUUID();
    const m = new Y.Map<unknown>();
    yEdges.set(id, m);
    doc.transact(() => {
      m.set("source", c.source);
      m.set("target", c.target);
      m.set("sourceHandle", c.sourceHandle ?? null);
      m.set("targetHandle", c.targetHandle ?? null);
      m.set("label", "");
      m.set("directed", true);
    });
    setSelectedNode(null);
    setSelectedEdge(id);
  }

  const nodeMap = selectedNode ? yNodes.get(selectedNode) : undefined;
  const edgeMap = selectedEdge ? yEdges.get(selectedEdge) : undefined;

  return (
    <div className="relations">
      <div className="relations-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onConnect={onConnect}
          onNodeClick={(_, n) => {
            setSelectedEdge(null);
            setSelectedNode(n.id);
          }}
          onEdgeClick={(_, e) => {
            setSelectedNode(null);
            setSelectedEdge(e.id);
          }}
          onPaneClick={() => {
            setSelectedNode(null);
            setSelectedEdge(null);
          }}
          onNodesDelete={(ns) => ns.forEach((n) => deleteNode(n.id))}
          onEdgesDelete={(es) => es.forEach((e) => yEdges.delete(e.id))}
          connectionMode={ConnectionMode.Loose}
          deleteKeyCode={null}
          fitView
          minZoom={0.2}
        >
          <Background color="#2e333b" gap={24} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeColor={(n) => (n.data as NpcData).color} maskColor="rgba(0,0,0,0.5)" />
        </ReactFlow>
        <div className="relations-toolbar">
          <button onClick={addNode}>＋ NPCを追加</button>
          <span className="muted hint">カードの縁の点から別のカードへドラッグすると関係線を引けます</span>
        </div>
      </div>
      {nodeMap && selectedNode && (
        <NodePanel key={selectedNode} m={nodeMap} onDelete={() => deleteNode(selectedNode)} onClose={() => setSelectedNode(null)} />
      )}
      {edgeMap && selectedEdge && (
        <EdgePanel
          key={selectedEdge}
          m={edgeMap}
          sourceName={String(yNodes.get(String(edgeMap.get("source")))?.get("name") || "名無し")}
          targetName={String(yNodes.get(String(edgeMap.get("target")))?.get("name") || "名無し")}
          onDelete={() => yEdges.delete(selectedEdge)}
          onClose={() => setSelectedEdge(null)}
        />
      )}
    </div>
  );
}

function Field({ m, k, label, multiline, placeholder }: { m: Y.Map<unknown>; k: string; label: string; multiline?: boolean; placeholder?: string }) {
  const value = String(m.get(k) ?? "");
  return (
    <label className="field wide">
      <span>{label}</span>
      {multiline ? (
        <textarea value={value} rows={8} onChange={(e) => m.set(k, e.target.value)} placeholder={placeholder} />
      ) : (
        <input value={value} onChange={(e) => m.set(k, e.target.value)} placeholder={placeholder} autoFocus={k === "name" && !value} />
      )}
    </label>
  );
}

function NodePanel({ m, onDelete, onClose }: { m: Y.Map<unknown>; onDelete: () => void; onClose: () => void }) {
  useYObserve(m);
  return (
    <aside className="side-panel">
      <div className="sheet-head">
        <h2>{String(m.get("name") || "名無し")}</h2>
        <div className="sheet-actions">
          <button onClick={() => confirm("このNPCと、つながっている関係線を削除しますか？") && onDelete()}>削除</button>
          <button onClick={onClose}>閉じる</button>
        </div>
      </div>
      <div className="panel-fields">
        <Field m={m} k="name" label="名前" placeholder="例: 宮下 静香" />
        <Field m={m} k="affiliation" label="所属・肩書き" placeholder="例: ○○村 村長" />
        <label className="field wide">
          <span>状態</span>
          <select value={String(m.get("status") ?? "生存")} onChange={(e) => m.set("status", e.target.value)}>
            {NPC_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <div className="field wide">
          <span>色</span>
          <div className="color-row">
            {COLORS.map((c) => (
              <button
                key={c}
                className={`swatch${m.get("color") === c ? " active" : ""}`}
                style={{ background: c }}
                onClick={() => m.set("color", c)}
                aria-label={c}
              />
            ))}
          </div>
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={Boolean(m.get("isPc"))} onChange={(e) => m.set("isPc", e.target.checked)} />
          探索者（PC）として表示
        </label>
        <Field m={m} k="memo" label="メモ（判明した情報、初登場、発言など）" multiline />
      </div>
    </aside>
  );
}

function EdgePanel({ m, sourceName, targetName, onDelete, onClose }: { m: Y.Map<unknown>; sourceName: string; targetName: string; onDelete: () => void; onClose: () => void }) {
  useYObserve(m);
  const directed = m.get("directed") !== false;
  return (
    <aside className="side-panel">
      <div className="sheet-head">
        <h2>関係</h2>
        <div className="sheet-actions">
          <button onClick={onDelete}>削除</button>
          <button onClick={onClose}>閉じる</button>
        </div>
      </div>
      <p className="muted">
        {sourceName} {directed ? "→" : "―"} {targetName}
      </p>
      <div className="panel-fields">
        <Field m={m} k="label" label="関係（線に表示）" placeholder="例: 父、雇い主、恋慕、敵対" />
        <label className="checkbox">
          <input type="checkbox" checked={directed} onChange={(e) => m.set("directed", e.target.checked)} />
          矢印を付ける（一方向の関係）
        </label>
        {directed && (
          <button
            onClick={() => {
              const s = m.get("source");
              const sh = m.get("sourceHandle");
              m.doc!.transact(() => {
                m.set("source", m.get("target"));
                m.set("sourceHandle", m.get("targetHandle") ?? null);
                m.set("target", s);
                m.set("targetHandle", sh ?? null);
              });
            }}
          >
            矢印の向きを逆にする
          </button>
        )}
        <Field m={m} k="memo" label="メモ" multiline />
      </div>
    </aside>
  );
}
