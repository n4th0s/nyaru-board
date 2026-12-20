import { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useState } from "react";
import * as Y from "yjs";
import { useAuth } from "./auth.tsx";

function collabUrl(): string {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/collab`;
}

export type SharedDoc = { doc: Y.Doc; provider: HocuspocusProvider; synced: boolean };

/** 名前付きの共有ドキュメントに接続する。全員の編集がリアルタイムで同期される */
export function useSharedDoc(name: string): SharedDoc | null {
  const { token, logout } = useAuth();
  const [state, setState] = useState<SharedDoc | null>(null);

  useEffect(() => {
    if (!token) return;
    const doc = new Y.Doc();
    const provider = new HocuspocusProvider({
      url: collabUrl(),
      name,
      document: doc,
      token,
      onAuthenticationFailed: () => logout(),
      onSynced: () => setState({ doc, provider, synced: true }),
    });
    setState({ doc, provider, synced: false });
    return () => {
      provider.destroy();
      doc.destroy();
    };
  }, [name, token, logout]);

  return state;
}

/** Y の型が変わるたびに再描画する */
export function useYObserve(target: Y.AbstractType<any> | undefined): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!target) return;
    const handler = () => setTick((t) => t + 1);
    target.observeDeep(handler);
    return () => target.unobserveDeep(handler);
  }, [target]);
}
