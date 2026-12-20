import {
  CaptureUpdateAction,
  Excalidraw,
  reconcileElements,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import type {
  BinaryFileData,
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from "@excalidraw/excalidraw/types";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as Y from "yjs";
import { useSharedDoc } from "../collab.ts";
import { colorFor, getDisplayName } from "../identity.ts";
import { useTheme } from "../theme.tsx";

const LOCAL = Symbol("local");

type AwarenessState = {
  user?: { name: string; color: string };
  pointer?: { x: number; y: number; tool: "pointer" | "laser" };
  button?: "up" | "down";
  selectedElementIds?: Record<string, true>;
};

function byIndex(a: OrderedExcalidrawElement, b: OrderedExcalidrawElement): number {
  const ai = a.index ?? "";
  const bi = b.index ?? "";
  return ai < bi ? -1 : ai > bi ? 1 : 0;
}

export function Whiteboard({ boardId }: { boardId: string }) {
  const shared = useSharedDoc(`board:${boardId}`);
  if (!shared?.synced) return <div className="placeholder">ボードを読み込み中…</div>;
  return <WhiteboardCanvas doc={shared.doc} provider={shared.provider} />;
}

function WhiteboardCanvas({ doc, provider }: { doc: Y.Doc; provider: NonNullable<ReturnType<typeof useSharedDoc>>["provider"] }) {
  const yElements = useMemo(() => doc.getMap<OrderedExcalidrawElement>("elements"), [doc]);
  const yFiles = useMemo(() => doc.getMap<BinaryFileData>("files"), [doc]);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const { theme } = useTheme();
  // 各要素について、同期済みのバージョン番号を覚えておき、変わったものだけ送る
  const knownVersions = useRef(new Map<string, number>());

  const initialData = useMemo(() => {
    const elements = [...yElements.values()].sort(byIndex);
    for (const el of elements) knownVersions.current.set(el.id, el.version);
    const files: BinaryFiles = Object.fromEntries(yFiles.entries());
    return { elements, files, scrollToContent: true };
    // 初回表示時の内容だけ使う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 他の人の変更を反映する
  useEffect(() => {
    if (!api) return;
    const onElements = (_e: Y.YMapEvent<OrderedExcalidrawElement>, tr: Y.Transaction) => {
      if (tr.origin === LOCAL) return;
      const remote = [...yElements.values()].sort(byIndex);
      for (const el of remote) knownVersions.current.set(el.id, el.version);
      const reconciled = reconcileElements(
        api.getSceneElementsIncludingDeleted(),
        remote as RemoteExcalidrawElement[],
        api.getAppState(),
      );
      api.updateScene({ elements: reconciled, captureUpdate: CaptureUpdateAction.NEVER });
    };
    const onFiles = (e: Y.YMapEvent<BinaryFileData>, tr: Y.Transaction) => {
      if (tr.origin === LOCAL) return;
      const added = [...e.keysChanged].map((k) => yFiles.get(k)).filter((f): f is BinaryFileData => !!f);
      if (added.length) api.addFiles(added);
    };
    yElements.observe(onElements);
    yFiles.observe(onFiles);
    return () => {
      yElements.unobserve(onElements);
      yFiles.unobserve(onFiles);
    };
  }, [api, yElements, yFiles]);

  // 他の人のカーソルを表示する
  useEffect(() => {
    const awareness = provider.awareness;
    if (!api || !awareness) return;
    const name = getDisplayName();
    awareness.setLocalStateField("user", { name, color: colorFor(name) });
    const onAwareness = () => {
      const collaborators = new Map<SocketId, Collaborator>();
      awareness.getStates().forEach((state: AwarenessState, clientId: number) => {
        if (clientId === doc.clientID || !state.user) return;
        collaborators.set(String(clientId) as SocketId, {
          id: String(clientId),
          username: state.user.name,
          color: { background: state.user.color, stroke: state.user.color },
          pointer: state.pointer,
          button: state.button,
          selectedElementIds: state.selectedElementIds,
        });
      });
      api.updateScene({ collaborators });
    };
    awareness.on("change", onAwareness);
    onAwareness();
    return () => {
      awareness.off("change", onAwareness);
      awareness.setLocalStateField("pointer", undefined);
    };
  }, [api, provider, doc]);

  function onChange(elements: readonly OrderedExcalidrawElement[], _appState: unknown, files: BinaryFiles) {
    const changed = elements.filter((el) => knownVersions.current.get(el.id) !== el.version);
    const newFiles = Object.values(files).filter((f) => !yFiles.has(f.id));
    if (!changed.length && !newFiles.length) return;
    doc.transact(() => {
      for (const el of changed) {
        knownVersions.current.set(el.id, el.version);
        yElements.set(el.id, el);
      }
      for (const f of newFiles) yFiles.set(f.id, f);
    }, LOCAL);
  }

  const lastPointerSent = useRef(0);

  return (
    <div className="whiteboard">
      <Excalidraw
        excalidrawAPI={setApi}
        initialData={initialData}
        onChange={onChange}
        isCollaborating
        langCode="ja-JP"
        theme={theme}
        onPointerUpdate={({ pointer, button }) => {
          const now = Date.now();
          if (now - lastPointerSent.current < 40) return;
          lastPointerSent.current = now;
          provider.awareness?.setLocalStateField("pointer", pointer);
          provider.awareness?.setLocalStateField("button", button);
        }}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
      />
    </div>
  );
}
