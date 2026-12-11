// @vitest-environment happy-dom
import { findByRole, fireEvent, getByRole, getByTestId, waitFor } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ChooseView,
  PasskeyEnrollView,
  SuggestView,
  TotpEnrollView,
  VerifyView,
} from "./SecondFactorViews";

const CODES = ["AAAA-BBBB-CCCC-0001", "AAAA-BBBB-CCCC-0002"];
const noop = () => {};

function mountView(view: unknown) {
  const container = document.createElement("div");
  document.body.append(container);
  render(view as never, container);
  return container;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("ChooseView selection cards", () => {
  it("keeps the button names and ties the chips to them as descriptions", () => {
    const c = mountView(
      <ChooseView passkeySupported busy={false} onPasskey={noop} onTotp={noop} />,
    );
    const passkey = getByRole(c, "button", { name: "パスキーを登録する（おすすめ）" });
    expect(passkey).toHaveProperty("type", "button");
    expect(
      getByRole(c, "button", { name: "パスキーを登録する（おすすめ）", description: /指紋/ }),
    ).toBe(passkey);
    expect(passkey.getAttribute("aria-describedby")).toBeTruthy();
    const desc = getByRole(c, "button", { name: "認証アプリを使う", description: /6 桁のコード/ });
    expect(desc.getAttribute("data-testid")).toBe("choose-totp");
    for (const chip of ["指紋", "顔", "画面ロック"]) {
      expect(passkey.textContent).toContain(chip);
    }
  });

  it("omits the passkey card where it is unsupported and highlights the app card", () => {
    const c = mountView(
      <ChooseView passkeySupported={false} busy={false} onPasskey={noop} onTotp={noop} />,
    );
    expect(c.querySelector("[data-testid=choose-passkey]")).toBeNull();
    expect(getByTestId(c, "choose-totp").className).toContain("factor-choice-primary");
  });

  it("does not fire while busy", () => {
    const onTotp = vi.fn();
    const c = mountView(<ChooseView passkeySupported busy onPasskey={noop} onTotp={onTotp} />);
    fireEvent.click(getByTestId(c, "choose-totp"));
    expect(onTotp).not.toHaveBeenCalled();
  });
});

describe("recovery codes sheet", () => {
  const mount = () =>
    mountView(<PasskeyEnrollView recoveryCodes={CODES} busy={false} onRegister={noop} />);

  it("copies the codes joined by newlines and says so for a moment", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const c = mount();
    fireEvent.click(getByTestId(c, "recovery-codes-copy"));
    expect(writeText).toHaveBeenCalledWith(CODES.join("\n"));
    await waitFor(() =>
      expect(getByTestId(c, "recovery-codes-copy").textContent).toContain("コピーしました"),
    );
    expect((getByTestId(c, "recovery-codes-saved") as HTMLInputElement).checked).toBe(false);
  });

  it("does nothing, without throwing, when the clipboard is unavailable or refuses", async () => {
    vi.stubGlobal("navigator", {});
    const c = mount();
    expect(() => fireEvent.click(getByTestId(c, "recovery-codes-copy"))).not.toThrow();
    expect(getByTestId(c, "recovery-codes-copy").textContent).not.toContain("コピーしました");

    const writeText = vi.fn(async () => {
      throw new Error("denied");
    });
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    fireEvent.click(getByTestId(c, "recovery-codes-copy"));
    await Promise.resolve();
    await Promise.resolve();
    expect(getByTestId(c, "recovery-codes-copy").textContent).not.toContain("コピーしました");
  });

  it("downloads the dated recovery codes file, releases the URL and leaves the box unticked", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 0, 4, 12));
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:codes");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clicked: { name: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ name: this.download, href: this.href });
    });
    const c = mount();
    vi.setSystemTime(new Date(2026, 0, 5, 12));
    fireEvent.click(getByTestId(c, "recovery-codes-download"));
    expect(clicked).toEqual([{ name: "zedi-recovery-codes-2026-01-05.txt", href: "blob:codes" }]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0]?.[0];
    if (!(blob instanceof Blob)) throw new Error("復旧用コードのファイルがありません");
    expect(blob.type).toBe("text/plain;charset=utf-8");
    const text = await blob.text();
    expect(text).toContain("Zedi の復旧用コード\n発行日: 2026-01-05\n");
    expect(text.endsWith(`\n\n${CODES.join("\n")}\n`)).toBe(true);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:codes");
    expect((getByTestId(c, "recovery-codes-saved") as HTMLInputElement).checked).toBe(false);
  });

  it("keeps the list markup and the register button locked until saved", () => {
    const c = mount();
    const list = getByRole(c, "list", { name: "復旧用コード" });
    expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual(CODES);
    expect(c.querySelector(".recovery-sheet")).not.toBeNull();
    expect((getByTestId(c, "passkey-register") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(getByTestId(c, "recovery-codes-saved"));
    return waitFor(() =>
      expect((getByTestId(c, "passkey-register") as HTMLButtonElement).disabled).toBe(false),
    );
  });
});

describe("TotpEnrollView steps", () => {
  it("puts the QR, key, link and input in exactly two numbered steps", () => {
    const c = mountView(
      <TotpEnrollView
        secret="JBSWY3DPEHPK3PXP"
        uri="otpauth://totp/x?secret=JBSWY3DPEHPK3PXP"
        busy={false}
        onSubmit={noop}
      />,
    );
    const steps = c.querySelectorAll("ol.factor-steps > li");
    expect(steps).toHaveLength(2);
    const [scan, enter] = [...steps];
    expect(scan?.querySelector("svg.qr-code")).not.toBeNull();
    expect(scan?.querySelector("[data-testid=totp-secret]")?.textContent).toBe(
      "JBSW Y3DP EHPK 3PXP",
    );
    expect(scan?.querySelector("a")?.getAttribute("href")).toContain("otpauth://");
    expect(enter?.querySelector("[data-testid=totp-code]")).not.toBeNull();
  });
});

describe("SuggestView and VerifyView", () => {
  it("keeps the suggestion buttons", () => {
    const c = mountView(<SuggestView other="totp" busy={false} onAdd={noop} onLater={noop} />);
    expect(getByRole(c, "button", { name: "認証アプリも登録する" })).toBeTruthy();
    expect(getByRole(c, "button", { name: "あとで" })).toBeTruthy();
  });

  it("keeps the names of the other-method buttons and switches on click", async () => {
    const onSwitch = vi.fn();
    const c = mountView(
      <VerifyView
        method="totp"
        available={{ passkey: true, totp: true, recovery: true }}
        busy={false}
        onPasskey={noop}
        onCode={noop}
        onSwitch={onSwitch}
      />,
    );
    expect(c.querySelector("[data-testid=totp-code]")).not.toBeNull();
    expect(c.textContent).toContain("別の方法");
    fireEvent.click(await findByRole(c, "button", { name: "パスキーを使う" }));
    expect(onSwitch).toHaveBeenCalledWith("passkey");
    expect(getByRole(c, "button", { name: "復旧用コードを使う" })).toBeTruthy();
    expect(c.querySelector("button[name], [role=button]")).toBeNull();
  });
});
