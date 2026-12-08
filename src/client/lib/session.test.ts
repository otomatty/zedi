import { describe, expect, it, vi } from "vitest";
import { createSessionStore, type Me } from "./session";

const me: Me = { user: { id: "u1", email: "a@example.com", name: "" }, defaultNoteId: "n1" };

describe("createSessionStore", () => {
  it("starts loading, then becomes signed in when /api/me succeeds", async () => {
    const store = createSessionStore(async () => me);
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.get()).toEqual({ status: "loading" });
    await store.refresh();
    expect(store.get()).toEqual({ status: "signedIn", me });
    expect(listener).toHaveBeenCalled();
  });

  it("becomes signed out when there is no session", async () => {
    const store = createSessionStore(async () => null);
    await store.refresh();
    expect(store.get()).toEqual({ status: "signedOut" });
  });

  it("asks for the second factor when the session has passed only Google", async () => {
    const store = createSessionStore(async () => "secondFactor");
    await store.refresh();
    expect(store.get()).toEqual({ status: "secondFactor" });
  });

  it("reports the session as unavailable when /api/me cannot be reached, and recovers", async () => {
    let online = false;
    const store = createSessionStore(async () => {
      if (!online) throw new TypeError("Failed to fetch");
      return me;
    });

    await store.refresh();
    expect(store.get()).toEqual({ status: "unavailable" });

    online = true;
    await store.refresh();
    expect(store.get()).toEqual({ status: "signedIn", me });
  });

  it("can be reset to signed out (after sign-out)", async () => {
    const store = createSessionStore(async () => me);
    await store.refresh();
    store.signOut();
    expect(store.get()).toEqual({ status: "signedOut" });
  });

  describe("when the sign-in ends without the user signing out", () => {
    it("reports it once when a signed-in session is found gone", async () => {
      let current: Me | null = me;
      const onSignInEnded = vi.fn();
      const store = createSessionStore(async () => current, { onSignInEnded });
      await store.refresh();
      current = null;
      await store.refresh();
      expect(store.get()).toEqual({ status: "signedOut" });
      expect(onSignInEnded).toHaveBeenCalledTimes(1);
      await store.refresh();
      expect(onSignInEnded).toHaveBeenCalledTimes(1);
    });

    it("works without a listener", async () => {
      let current: Me | null = me;
      const store = createSessionStore(async () => current);
      await store.refresh();
      current = null;
      await store.refresh();
      expect(store.get()).toEqual({ status: "signedOut" });
    });

    it("stays quiet on a fresh load that finds no session", async () => {
      const onSignInEnded = vi.fn();
      const store = createSessionStore(async () => null, { onSignInEnded });
      await store.refresh();
      expect(onSignInEnded).not.toHaveBeenCalled();
    });

    it("stays quiet when the user signs out", async () => {
      const onSignInEnded = vi.fn();
      const store = createSessionStore(async () => me, { onSignInEnded });
      await store.refresh();
      store.signOut();
      await store.refresh();
      expect(onSignInEnded).not.toHaveBeenCalled();
    });

    it("stays quiet when the server cannot be reached", async () => {
      let online = true;
      const onSignInEnded = vi.fn();
      const store = createSessionStore(
        async () => {
          if (!online) throw new TypeError("Failed to fetch");
          return me;
        },
        { onSignInEnded },
      );
      await store.refresh();
      online = false;
      await store.refresh();
      expect(onSignInEnded).not.toHaveBeenCalled();
    });
  });
});
