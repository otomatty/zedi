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

    it("reports it when a 401 follows a network failure", async () => {
      let result: Me | null | "down" = me;
      const onSignInEnded = vi.fn();
      const store = createSessionStore(
        async () => {
          if (result === "down") throw new TypeError("Failed to fetch");
          return result;
        },
        { onSignInEnded },
      );
      await store.refresh();
      result = "down";
      await store.refresh();
      expect(store.get()).toEqual({ status: "unavailable" });
      expect(onSignInEnded).not.toHaveBeenCalled();
      result = null;
      await store.refresh();
      expect(onSignInEnded).toHaveBeenCalledTimes(1);
      expect(store.get()).toEqual({ status: "signedOut" });
    });

    it("stays quiet on a 401 after the user signed out, even across a network failure", async () => {
      let result: Me | null | "down" = me;
      const onSignInEnded = vi.fn();
      const store = createSessionStore(
        async () => {
          if (result === "down") throw new TypeError("Failed to fetch");
          return result;
        },
        { onSignInEnded },
      );
      await store.refresh();
      store.signOut();
      result = "down";
      await store.refresh();
      result = null;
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

describe("staging gate", () => {
  type Result = Me | null | "secondFactor" | "stagingGate";

  it("is its own state when the passphrase has not been entered", async () => {
    const store = createSessionStore(async () => "stagingGate");
    await store.refresh();
    expect(store.get()).toEqual({ status: "stagingGate" });
  });

  it("does not end the sign-in when the pass expires, and resumes after the passphrase", async () => {
    let current: Result = me;
    const onSignInEnded = vi.fn();
    const store = createSessionStore(async () => current, { onSignInEnded });
    await store.refresh();
    current = "stagingGate";
    await store.refresh();
    expect(store.get()).toEqual({ status: "stagingGate" });
    current = me;
    await store.refresh();
    expect(store.get()).toEqual({ status: "signedIn", me });
    expect(onSignInEnded).not.toHaveBeenCalled();
  });

  it("still reports a real 401 after the gate once", async () => {
    let current: Result = me;
    const onSignInEnded = vi.fn();
    const store = createSessionStore(async () => current, { onSignInEnded });
    await store.refresh();
    current = "stagingGate";
    await store.refresh();
    current = null;
    await store.refresh();
    expect(store.get()).toEqual({ status: "signedOut" });
    expect(onSignInEnded).toHaveBeenCalledTimes(1);
  });

  it("becomes signed out without a notice when nobody was signed in", async () => {
    let current: Result = "stagingGate";
    const onSignInEnded = vi.fn();
    const store = createSessionStore(async () => current, { onSignInEnded });
    await store.refresh();
    current = null;
    await store.refresh();
    expect(store.get()).toEqual({ status: "signedOut" });
    expect(onSignInEnded).not.toHaveBeenCalled();
  });

  it("confirmSignedIn moves to the gate without ending the sign-in", async () => {
    let current: Result = me;
    const onSignInEnded = vi.fn();
    const store = createSessionStore(async () => current, { onSignInEnded });
    await store.refresh();
    current = "stagingGate";
    await store.confirmSignedIn();
    expect(store.get()).toEqual({ status: "stagingGate" });
    expect(onSignInEnded).not.toHaveBeenCalled();
    current = null;
    await store.confirmSignedIn();
    expect(onSignInEnded).toHaveBeenCalledTimes(1);
  });
});

describe("confirmSignedIn", () => {
  it("ends the sign-in on a 401 without passing through unavailable", async () => {
    let current: Me | null = me;
    const onSignInEnded = vi.fn();
    const store = createSessionStore(async () => current, { onSignInEnded });
    await store.refresh();
    current = null;
    await store.confirmSignedIn();
    expect(store.get()).toEqual({ status: "signedOut" });
    expect(onSignInEnded).toHaveBeenCalledTimes(1);
  });

  it("keeps the state on a network failure", async () => {
    let down = false;
    const onSignInEnded = vi.fn();
    const store = createSessionStore(
      async () => {
        if (down) throw new TypeError("Failed to fetch");
        return me;
      },
      { onSignInEnded },
    );
    await store.refresh();
    down = true;
    await store.confirmSignedIn();
    expect(store.get()).toEqual({ status: "signedIn", me });
    expect(onSignInEnded).not.toHaveBeenCalled();
  });

  it("keeps the state when the second factor is asked for", async () => {
    let result: Me | "secondFactor" = me;
    const store = createSessionStore(async () => result);
    await store.refresh();
    result = "secondFactor";
    await store.confirmSignedIn();
    expect(store.get()).toEqual({ status: "signedIn", me });
  });

  it("updates me while signed in", async () => {
    let current = me;
    const store = createSessionStore(async () => current);
    await store.refresh();
    current = { ...me, defaultNoteId: "n2" };
    await store.confirmSignedIn();
    expect(store.get()).toEqual({ status: "signedIn", me: current });
  });

  it("does nothing when the user was not signed in", async () => {
    const fetchMe = vi.fn(async () => null);
    const onSignInEnded = vi.fn();
    const store = createSessionStore(fetchMe, { onSignInEnded });
    await store.confirmSignedIn();
    expect(fetchMe).not.toHaveBeenCalled();
    expect(onSignInEnded).not.toHaveBeenCalled();
    expect(store.get()).toEqual({ status: "loading" });
  });

  it("does nothing after the user signed out", async () => {
    const fetchMe = vi.fn(async () => me);
    const store = createSessionStore(fetchMe);
    await store.refresh();
    store.signOut();
    fetchMe.mockClear();
    await store.confirmSignedIn();
    expect(fetchMe).not.toHaveBeenCalled();
    expect(store.get()).toEqual({ status: "signedOut" });
  });
});
