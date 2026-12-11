// @vitest-environment happy-dom
import { findByRole, fireEvent, queryByRole, waitFor } from "@testing-library/dom";
import { render, useState } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { markAccountDeleted } from "../lib/accountDeleted";
import { markSignInEnded, takeSignInEndedNotice } from "../lib/signInEnded";
import { SignInPage, type SignInOptions } from "./SignInPage";

function mount(options: SignInOptions | Error, startSignIn = vi.fn(async () => {})) {
  const container = document.createElement("div");
  document.body.append(container);
  const loadOptions = async () => {
    if (options instanceof Error) throw options;
    return options;
  };
  render(<SignInPage loadOptions={loadOptions} startSignIn={startSignIn} />, container);
  return { container, startSignIn };
}

describe("SignInPage", () => {
  it("offers Google and starts its sign-in", async () => {
    const { container, startSignIn } = mount({ google: true, testIdp: false });

    fireEvent.click(await findByRole(container, "button", { name: "Google で続ける" }));

    await waitFor(() => expect(startSignIn).toHaveBeenCalledWith("google", "/notes"));
    expect(container.textContent).not.toContain("テスト用 IdP");
  });

  it("offers the test IdP only where the server enables it", async () => {
    const { container, startSignIn } = mount({ google: false, testIdp: true });

    fireEvent.click(await findByRole(container, "button", { name: "テスト用 IdP でサインイン" }));

    await waitFor(() => expect(startSignIn).toHaveBeenCalledWith("test-idp", "/notes"));
    expect(container.querySelector("[data-testid=sign-in-google]")).toBeNull();
  });

  it("returns to the URL being viewed after sign-in", async () => {
    window.history.replaceState(null, "", "/notes/abc?x=1");
    try {
      const { container, startSignIn } = mount({ google: true, testIdp: false });
      fireEvent.click(await findByRole(container, "button", { name: "Google で続ける" }));
      await waitFor(() => expect(startSignIn).toHaveBeenCalledWith("google", "/notes/abc?x=1"));
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("never returns to a path outside the app", async () => {
    window.history.replaceState(null, "", "/unknown/page");
    try {
      const { container, startSignIn } = mount({ google: true, testIdp: false });
      fireEvent.click(await findByRole(container, "button", { name: "Google で続ける" }));
      await waitFor(() => expect(startSignIn).toHaveBeenCalledWith("google", "/notes"));
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("no longer asks for an e-mail address", async () => {
    // マジックリンクは廃止した。メールアドレスの入力欄は出さない。
    // Magic links are gone, so there is no e-mail field.
    const { container } = mount({ google: true, testIdp: true });
    await findByRole(container, "button", { name: "Google で続ける" });
    expect(container.querySelector("input[type=email]")).toBeNull();
  });

  it("says so when no provider is available", async () => {
    const { container } = mount({ google: false, testIdp: false });
    expect((await findByRole(container, "alert")).textContent).toContain("サインインの方法");
  });

  it("shows an error and lets the user retry when the options cannot be loaded", async () => {
    const loadOptions = vi
      .fn<() => Promise<SignInOptions>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ google: true, testIdp: false });
    const container = document.createElement("div");
    document.body.append(container);
    render(<SignInPage loadOptions={loadOptions} startSignIn={vi.fn()} />, container);

    expect((await findByRole(container, "alert")).textContent).toContain("読み込めませんでした");
    fireEvent.click(await findByRole(container, "button", { name: "再読み込み" }));

    expect(await findByRole(container, "button", { name: "Google で続ける" })).toBeTruthy();
    expect(loadOptions).toHaveBeenCalledTimes(2);
  });

  it("shows an error when the sign-in cannot start, and keeps the button usable", async () => {
    const startSignIn = vi.fn(async () => {
      throw new Error("network");
    });
    const { container } = mount({ google: true, testIdp: false }, startSignIn);
    const button = await findByRole(container, "button", { name: "Google で続ける" });

    fireEvent.click(button);

    expect((await findByRole(container, "alert")).textContent).toContain("開始できませんでした");
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it("keeps the Google button name and shows a short hint chip instead of a paragraph", async () => {
    const { container } = mount({ google: true, testIdp: false });
    const button = await findByRole(container, "button", { name: "Google で続ける" });
    expect(button.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    const hint = container.querySelector(".auth-hint");
    expect(hint?.textContent).toContain("はじめてでも同じボタンで登録");
    expect(container.textContent).not.toContain("はじめての方も");
  });

  it("labels the test IdP as for development only where it is enabled", async () => {
    const withIdp = mount({ google: true, testIdp: true });
    await findByRole(withIdp.container, "button", { name: "テスト用 IdP でサインイン" });
    expect(withIdp.container.textContent).toContain("開発用");

    const without = mount({ google: true, testIdp: false });
    await findByRole(without.container, "button", { name: "Google で続ける" });
    expect(without.container.textContent).not.toContain("開発用");
  });

  it("tells once that the account was deleted", async () => {
    markAccountDeleted();
    const first = mount({ google: true, testIdp: false });
    expect((await findByRole(first.container, "status")).textContent).toContain(
      "アカウントを削除しました。ご利用ありがとうございました。",
    );
    const second = mount({ google: true, testIdp: false });
    await findByRole(second.container, "button", { name: "Google で続ける" });
    expect(queryByRole(second.container, "status")).toBeNull();
  });

  it("tells once that the sign-in ended on another device", async () => {
    markSignInEnded();
    const first = mount({ google: true, testIdp: false });
    expect((await findByRole(first.container, "status")).textContent).toContain(
      "サインインが終わりました。もう一度サインインしてください。",
    );
    const second = mount({ google: true, testIdp: false });
    await findByRole(second.container, "button", { name: "Google で続ける" });
    expect(queryByRole(second.container, "status")).toBeNull();
  });

  it("puts the account deletion first and drops the other notice", async () => {
    markAccountDeleted();
    markSignInEnded();
    const first = mount({ google: true, testIdp: false });
    const band = await findByRole(first.container, "status");
    expect(band.textContent).toContain("アカウントを削除しました");
    expect(first.container.textContent).not.toContain("サインインが終わりました");
    const second = mount({ google: true, testIdp: false });
    await findByRole(second.container, "button", { name: "Google で続ける" });
    expect(queryByRole(second.container, "status")).toBeNull();
  });
});

describe("SignInPage behind the staging gate", () => {
  function mountGate(
    submitPassphrase: (passphrase: string) => Promise<boolean>,
    loadOptions = vi.fn(async () => ({ google: true, testIdp: false })),
  ) {
    const container = document.createElement("div");
    document.body.append(container);
    const onStagingGatePassed = vi.fn();
    const view = (stagingGate: boolean) => (
      <SignInPage
        stagingGate={stagingGate}
        loadOptions={loadOptions}
        startSignIn={vi.fn()}
        submitPassphrase={submitPassphrase}
        onStagingGatePassed={onStagingGatePassed}
      />
    );
    render(view(true), container);
    return { container, loadOptions, onStagingGatePassed, view };
  }
  const input = (container: HTMLElement) =>
    container.querySelector("[data-testid=staging-passphrase]") as HTMLInputElement;
  const submit = (container: HTMLElement, value: string) => {
    input(container).value = value;
    // hono の form は、信頼できない submit に detail を要る。
    input(container).form?.dispatchEvent(
      new CustomEvent("submit", { bubbles: true, cancelable: true, detail: {} }),
    );
  };

  it("asks for the passphrase and neither loads options nor offers sign-in", () => {
    const { container, loadOptions } = mountGate(async () => true);
    expect(input(container).type).toBe("password");
    expect(input(container).name).toBe("passphrase");
    expect(container.textContent).toContain("ステージング環境");
    expect(container.textContent).toContain("30 日間");
    expect(queryByRole(container, "button", { name: "Google で続ける" })).toBeNull();
    expect(loadOptions).not.toHaveBeenCalled();
  });

  it("joins the two sentences of the note without a stray space", () => {
    const { container } = mountGate(async () => true);
    expect(container.querySelector(".staging-note")?.textContent).toBe(
      "一度通ると、このブラウザでは 30 日間入力を省けます。合言葉がわからないときは管理者に確認してください。",
    );
  });

  it("calls onStagingGatePassed with a correct passphrase", async () => {
    const submitPassphrase = vi.fn(async () => true);
    const { container, onStagingGatePassed } = mountGate(submitPassphrase);
    submit(container, "secret");
    await waitFor(() => expect(onStagingGatePassed).toHaveBeenCalledTimes(1));
    expect(submitPassphrase).toHaveBeenCalledWith("secret");
  });

  it("shows an alert tied to the field for a wrong passphrase and allows retry", async () => {
    const submitPassphrase = vi.fn(async () => false);
    const { container, onStagingGatePassed } = mountGate(submitPassphrase);
    submit(container, "bad");
    const alert = await findByRole(container, "alert");
    expect(alert.textContent).toContain("合言葉が違います。");
    expect(input(container).getAttribute("aria-invalid")).toBe("true");
    expect(input(container).getAttribute("aria-describedby")).toBe(alert.id);
    expect(alert.id).not.toBe("");
    expect(onStagingGatePassed).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        (container.querySelector("[data-testid=staging-passphrase-submit]") as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    submit(container, "again");
    await waitFor(() => expect(submitPassphrase).toHaveBeenCalledTimes(2));
  });

  it("shows a different alert when the check fails", async () => {
    const { container } = mountGate(async () => {
      throw new TypeError("Failed to fetch");
    });
    submit(container, "x");
    expect((await findByRole(container, "alert")).textContent).toContain(
      "合言葉を確認できませんでした。",
    );
  });

  it("disables the button while submitting", async () => {
    let finish: (ok: boolean) => void = () => {};
    const { container } = mountGate(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const button = container.querySelector(
      "[data-testid=staging-passphrase-submit]",
    ) as HTMLButtonElement;
    submit(container, "x");
    await waitFor(() => expect(button.disabled).toBe(true));
    finish(false);
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it("loads the sign-in options once the gate is passed", async () => {
    const { container, loadOptions, view } = mountGate(async () => true);
    render(view(false), container);
    expect(await findByRole(container, "button", { name: "Google で続ける" })).toBeTruthy();
    expect(loadOptions).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[data-testid=staging-passphrase]")).toBeNull();
    expect(container.textContent).not.toContain("ステージング環境");
  });

  // 実アプリと同じく、SignInPage を付け直さずに stagingGate だけ切り替える。
  function mountToggled() {
    const container = document.createElement("div");
    document.body.append(container);
    let setGate: (value: boolean) => void = () => {};
    function Host() {
      const [gate, set] = useState(true);
      setGate = set;
      return (
        <SignInPage
          stagingGate={gate}
          loadOptions={async () => ({ google: true, testIdp: false })}
          startSignIn={vi.fn()}
          submitPassphrase={async () => true}
        />
      );
    }
    render(<Host />, container);
    return { container, passGate: () => setGate(false) };
  }

  it("tells that the sign-in ended once the gate is passed, and clears the mark", async () => {
    const { container, passGate } = mountToggled();
    await waitFor(() => expect(input(container)).toBeTruthy());
    expect(queryByRole(container, "status")).toBeNull();
    markSignInEnded();
    passGate();
    expect((await findByRole(container, "status")).textContent).toContain(
      "サインインが終わりました。もう一度サインインしてください。",
    );
    expect(takeSignInEndedNotice()).toBe(false);
  });

  it("shows no notice after the gate is passed when nothing marked the sign-in as ended", async () => {
    const { container, passGate } = mountToggled();
    await waitFor(() => expect(input(container)).toBeTruthy());
    passGate();
    await findByRole(container, "button", { name: "Google で続ける" });
    expect(queryByRole(container, "status")).toBeNull();
  });

  it("shows no passphrase field without stagingGate", async () => {
    const { container } = mount({ google: true, testIdp: false });
    await findByRole(container, "button", { name: "Google で続ける" });
    expect(container.querySelector("[data-testid=staging-passphrase]")).toBeNull();
  });
});
