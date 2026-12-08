import { createPage } from "../api";
import { openDraftRoom } from "./draftRoom";
import type { PmNode } from "./markdownToDoc";

export interface DraftRoom {
  synced(): Promise<void>;
  write(nodes: PmNode[]): void;
  flushed(): Promise<void>;
  destroy(): void;
}

interface Deps {
  newId(): string;
  createPage(noteId: string, title: string, id: string): Promise<unknown>;
  openRoom(pageId: string): DraftRoom;
}

export class DraftWriteError extends Error {
  constructor(
    readonly pageId: string,
    cause: unknown,
  ) {
    super("The page was created but the draft could not be written", { cause });
    this.name = "DraftWriteError";
  }
}

const defaults: Deps = { newId: () => crypto.randomUUID(), createPage, openRoom: openDraftRoom };

/** ページを開かなくても他の人に見えるよう、サーバーに作ってから共有文書へ直接書く。 */
export async function createDraftPage(
  input: { noteId: string; title: string; nodes: PmNode[] },
  deps: Deps = defaults,
): Promise<{ id: string }> {
  const id = deps.newId();
  await deps.createPage(input.noteId, input.title, id);
  // ここから先の失敗は、ページが残っている印として pageId つきで伝える。
  let room: DraftRoom | null = null;
  try {
    room = deps.openRoom(id);
    await room.synced();
    room.write(input.nodes);
    await room.flushed();
  } catch (error) {
    throw new DraftWriteError(id, error);
  } finally {
    room?.destroy();
  }
  return { id };
}
