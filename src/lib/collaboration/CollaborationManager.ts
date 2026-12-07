import * as Y from "yjs";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { IndexeddbPersistence } from "y-indexeddb";
import { Awareness } from "y-protocols/awareness";
import type { UserPresence, ConnectionStatus, CollaborationState } from "./types";
import { getUserColor } from "./types";

export class CollaborationManager {
  private ydoc: Y.Doc;
  private wsProvider: HocuspocusProvider | null = null;
  private idbProvider: IndexeddbPersistence;
  private awareness: Awareness | null = null;
  private pageId: string;
  private userId: string;
  private userName: string;
  private listeners: Set<(state: CollaborationState) => void> = new Set();
  private state: CollaborationState;
  private destroyed = false;

  constructor(
    pageId: string,
    userId: string,
    userName: string,
    private getAuthToken: () => Promise<string | null>,
  ) {
    this.pageId = pageId;
    this.userId = userId;
    this.userName = userName;

    this.ydoc = new Y.Doc();

    this.state = {
      status: "connecting",
      isSynced: false,
      onlineUsers: [],
      pendingChanges: 0,
    };

    // IndexedDB 永続化（常時有効）
    // Always-on IndexedDB persistence; WebSocket sync starts after local load.
    this.idbProvider = new IndexeddbPersistence(`zedi-doc-${pageId}`, this.ydoc);

    this.idbProvider.on("synced", () => {
      this.connectWebSocket();
    });
  }

  private async connectWebSocket() {
    if (this.destroyed) return;
    const token = await this.getAuthToken();
    if (this.destroyed) return;
    if (!token) {
      console.warn("[Collab] No auth token, staying offline");
      this.updateState({ status: "disconnected" });
      return;
    }

    const wsUrl = import.meta.env.VITE_REALTIME_URL || "ws://localhost:1234";
    const documentName = `page-${this.pageId}`;

    this.wsProvider = new HocuspocusProvider({
      url: wsUrl,
      name: documentName,
      document: this.ydoc,
      token: async () => (await this.getAuthToken()) ?? "",
      onStatus: ({ status }) => {
        this.updateState({
          status: status as ConnectionStatus,
        });
      },
      onSynced: ({ state: isSynced }) => {
        this.updateState({ isSynced });
      },
    });

    this.awareness = this.wsProvider.awareness ?? null;

    if (this.awareness) {
      this.awareness.on("change", () => {
        this.updatePresence();
      });
      this.setLocalPresence({
        userId: this.userId,
        userName: this.userName,
        userColor: getUserColor(this.userId),
        status: "active",
        cursor: null,
        selection: null,
        lastActivity: Date.now(),
      });
    }
  }

  setLocalPresence(presence: Partial<UserPresence>) {
    if (!this.awareness) return;

    const current = this.awareness.getLocalState() || {};
    this.awareness.setLocalState({
      ...current,
      ...presence,
      userId: this.userId,
      lastActivity: Date.now(),
    });
  }

  updateCursor(anchor: number, head: number) {
    this.setLocalPresence({
      cursor: { anchor, head },
    });
  }

  updateSelection(from: number, to: number) {
    this.setLocalPresence({
      selection: from === to ? null : { from, to },
    });
  }

  private updatePresence() {
    if (!this.awareness) return;

    const states = this.awareness.getStates();
    const onlineUsers: UserPresence[] = [];

    states.forEach((state, clientId) => {
      if (clientId !== (this.awareness?.clientID ?? null) && state.userId) {
        onlineUsers.push(state as UserPresence);
      }
    });

    this.updateState({ onlineUsers });
  }

  private updateState(partial: Partial<CollaborationState>) {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((listener) => listener(this.state));
  }

  subscribe(listener: (state: CollaborationState) => void): () => void {
    this.listeners.add(listener);
    // 現在の状態を即座に通知
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  get document(): Y.Doc {
    return this.ydoc;
  }

  get xmlFragment(): Y.XmlFragment {
    return this.ydoc.getXmlFragment("default");
  }

  getAwareness(): Awareness | null {
    return this.awareness;
  }

  get isConnected(): boolean {
    return this.state.status === "connected";
  }

  reconnect() {
    const websocketProvider = (
      this.wsProvider as HocuspocusProvider & {
        configuration?: { websocketProvider?: { connect?: () => Promise<void>; status?: string } };
      }
    )?.configuration?.websocketProvider;
    if (websocketProvider && websocketProvider.status !== "connected") {
      websocketProvider.connect?.();
    }
  }

  destroy() {
    this.destroyed = true;

    // プレゼンスをクリア
    if (this.awareness) {
      this.awareness.setLocalState(null);
    }

    // 接続を閉じる
    this.wsProvider?.destroy();
    this.idbProvider.destroy();
    this.ydoc.destroy();

    this.listeners.clear();
  }
}
