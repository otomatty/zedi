import { describe, expect, it } from "vitest";
import type { NoteRole } from "../../shared/types";
import { REAUTHORIZE_INTERVAL_MS, planReauthorization } from "./reauthorize";

const live = new Set(["live"]);

describe("planReauthorization", () => {
  it("uses a 30 second refresh interval", () => {
    expect(REAUTHORIZE_INTERVAL_MS).toBe(30_000);
  });

  it("closes connections without access or a user ID in connection order", () => {
    const connections = [
      { id: "revoked", userId: "removed", sessionId: "s1", readOnly: true },
      { id: "keep", userId: "owner", sessionId: "live", readOnly: false },
      { id: "legacy", userId: null, sessionId: null, readOnly: false },
    ];
    const roles = new Map<string, NoteRole>([["owner", "owner"]]);
    expect(planReauthorization(connections, roles, live)).toEqual({
      close: ["revoked", "legacy"],
      endSession: [],
      setReadOnly: [],
    });
  });

  it("changes only stale permissions and applies the same role to each of a user's connections", () => {
    const connections = [
      { id: "downgraded-tab-2", userId: "downgraded", sessionId: "live", readOnly: false },
      { id: "upgraded", userId: "upgraded", sessionId: "live", readOnly: true },
      { id: "unchanged-viewer", userId: "viewer", sessionId: "live", readOnly: true },
      { id: "downgraded-tab-1", userId: "downgraded", sessionId: "live", readOnly: false },
      { id: "unchanged-editor", userId: "upgraded", sessionId: "live", readOnly: false },
      { id: "owner", userId: "owner", sessionId: "live", readOnly: true },
    ];
    const roles = new Map<string, NoteRole>([
      ["owner", "owner"],
      ["viewer", "viewer"],
      ["upgraded", "editor"],
      ["downgraded", "viewer"],
    ]);
    expect(planReauthorization(connections, roles, live)).toEqual({
      close: [],
      endSession: [],
      setReadOnly: [
        { id: "downgraded-tab-2", readOnly: true },
        { id: "upgraded", readOnly: false },
        { id: "downgraded-tab-1", readOnly: true },
        { id: "owner", readOnly: false },
      ],
    });
  });

  it("ends connections whose session is gone, keeps the others, and lets a revoked role win", () => {
    const connections = [
      { id: "ended", userId: "owner", sessionId: "gone", readOnly: false },
      { id: "kept", userId: "owner", sessionId: "live", readOnly: false },
      { id: "no-session", userId: "owner", sessionId: null, readOnly: false },
      { id: "ended-and-revoked", userId: "removed", sessionId: "gone", readOnly: false },
    ];
    const roles = new Map<string, NoteRole>([["owner", "owner"]]);
    expect(planReauthorization(connections, roles, live)).toEqual({
      close: ["no-session", "ended-and-revoked"],
      endSession: ["ended"],
      setReadOnly: [],
    });
  });

  it("does nothing when there are no connections", () => {
    expect(planReauthorization([], new Map([["owner", "owner"]]), live)).toEqual({
      close: [],
      endSession: [],
      setReadOnly: [],
    });
  });
});
