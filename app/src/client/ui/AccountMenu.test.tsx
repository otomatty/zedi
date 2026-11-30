// @vitest-environment happy-dom
import {
  findByRole,
  fireEvent,
  getByRole,
  getByTestId,
  queryByRole,
  waitFor,
} from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountMenu } from "./AccountMenu";

function mount(online: boolean) {
  const root = document.createElement("div");
  document.body.append(root);
  const onSignOut = vi.fn();
  render(
    <AccountMenu name="葵" email="a@example.test" online={online} onSignOut={onSignOut} />,
    root,
  );
  const trigger = getByRole(root, "button", { name: "アカウント" });
  fireEvent.click(trigger);
  return { root, trigger, onSignOut };
}

afterEach(() => document.body.replaceChildren());

describe("AccountMenu", () => {
  it("exposes the account and security destination, then dismisses with Escape", async () => {
    const { root, trigger } = mount(true);
    const menu = await findByRole(root, "dialog", { name: "アカウント" });
    expect(getByTestId(menu, "account-email").textContent).toBe("a@example.test");
    expect(menu.textContent).toContain("葵");
    expect(getByRole(menu, "link", { name: "セキュリティ" }).getAttribute("href")).toBe(
      "/settings/security",
    );
    fireEvent.keyDown(trigger, { key: "Escape" });
    await waitFor(() => expect(queryByRole(root, "dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it.each([true, false])("enforces sign-out availability when online is %s", async (online) => {
    const { root, onSignOut } = mount(online);
    const button = await findByRole<HTMLButtonElement>(root, "button", {
      name: "サインアウト",
    });
    expect(button.disabled).toBe(!online);
    expect(button.title).toBe(
      online ? "" : "オフライン中は未同期の変更を守るためサインアウトできません",
    );
    button.click();
    expect(onSignOut).toHaveBeenCalledTimes(online ? 1 : 0);
  });
});
