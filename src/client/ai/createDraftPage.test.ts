import { describe, expect, it, vi } from "vitest";
import { createDraftPage, DraftWriteError, type DraftRoom } from "./createDraftPage";
import type { PmNode } from "./markdownToDoc";

vi.mock("../api", () => ({ createPage: vi.fn(async () => ({})) }));
vi.mock("./draftRoom", () => ({ openDraftRoom: vi.fn() }));

const nodes: PmNode[] = [{ type: "paragraph" }];

function fakes(options: { createFails?: boolean; syncFails?: boolean; flushFails?: boolean } = {}) {
  const calls: string[] = [];
  const room: DraftRoom = {
    synced: async () => {
      calls.push("synced");
      if (options.syncFails) throw new Error("timeout");
    },
    write: (written) => void calls.push(`write:${written === nodes}`),
    flushed: async () => {
      calls.push("flushed");
      if (options.flushFails) throw new Error("closed");
    },
    destroy: () => void calls.push("destroy"),
  };
  const deps = {
    newId: () => "new-id",
    createPage: vi.fn(async (noteId: string, title: string, id: string) => {
      calls.push(`create:${noteId}:${title}:${id}`);
      if (options.createFails) throw new Error("409");
      return { id };
    }),
    openRoom: vi.fn((id: string) => {
      calls.push(`open:${id}`);
      return room;
    }),
  };
  return { calls, deps };
}

describe("createDraftPage", () => {
  it("deps を渡さなければ、新しい uuid でページを作り、同じ id の部屋を開く", async () => {
    const api = await import("../api");
    const room = await import("./draftRoom");
    const fake = fakes();
    vi.mocked(room.openDraftRoom).mockReturnValue({
      synced: async () => undefined,
      write: () => undefined,
      flushed: async () => undefined,
      destroy: () => undefined,
    });
    const { id } = await createDraftPage({ noteId: "n", title: "題", nodes });
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(api.createPage).toHaveBeenCalledWith("n", "題", id);
    expect(room.openDraftRoom).toHaveBeenCalledWith(id);
    expect(fake.calls).toEqual([]);
  });

  it("部屋を開けなくても、残ったページの id つきで伝える。元の失敗も cause に残す", async () => {
    const { deps } = fakes();
    const cause = new Error("no socket");
    deps.openRoom.mockImplementation(() => {
      throw cause;
    });
    const error = await createDraftPage({ noteId: "n", title: "題", nodes }, deps).catch((e) => e);
    expect(error).toBeInstanceOf(DraftWriteError);
    expect(error.pageId).toBe("new-id");
    expect(error.cause).toBe(cause);
    expect(error.name).toBe("DraftWriteError");
    expect(error.message).not.toBe("");
  });

  it("ページを作り、部屋がつながってから本文を書き、届くのを待って閉じる", async () => {
    const { calls, deps } = fakes();
    expect(await createDraftPage({ noteId: "n", title: "題", nodes }, deps)).toEqual({
      id: "new-id",
    });
    expect(calls).toEqual([
      "create:n:題:new-id",
      "open:new-id",
      "synced",
      "write:true",
      "flushed",
      "destroy",
    ]);
  });

  it("ページを作れなければ部屋を開かない", async () => {
    const { calls, deps } = fakes({ createFails: true });
    await expect(createDraftPage({ noteId: "n", title: "題", nodes }, deps)).rejects.toThrow("409");
    expect(calls.some((c) => c.startsWith("open"))).toBe(false);
  });

  it("つながらない・届かないときも部屋を閉じて、失敗を伝える", async () => {
    for (const options of [{ syncFails: true }, { flushFails: true }]) {
      const { calls, deps } = fakes(options);
      await expect(createDraftPage({ noteId: "n", title: "題", nodes }, deps)).rejects.toThrow();
      expect(calls.at(-1)).toBe("destroy");
    }
  });

  it("ページを作ったあとの失敗は、残ったページの id つきで伝える", async () => {
    for (const options of [{ syncFails: true }, { flushFails: true }]) {
      const { deps } = fakes(options);
      const error = await createDraftPage({ noteId: "n", title: "題", nodes }, deps).catch(
        (e) => e,
      );
      expect(error).toBeInstanceOf(DraftWriteError);
      expect((error as DraftWriteError).pageId).toBe("new-id");
    }
  });

  it("ページを作れなかった失敗は、そのまま伝える", async () => {
    const { deps } = fakes({ createFails: true });
    const error = await createDraftPage({ noteId: "n", title: "題", nodes }, deps).catch((e) => e);
    expect(error).not.toBeInstanceOf(DraftWriteError);
  });

  it("つながらなければ本文は書かない", async () => {
    const { calls, deps } = fakes({ syncFails: true });
    await expect(createDraftPage({ noteId: "n", title: "題", nodes }, deps)).rejects.toThrow();
    expect(calls.some((c) => c.startsWith("write"))).toBe(false);
  });
});
