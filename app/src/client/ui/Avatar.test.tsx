// @vitest-environment happy-dom
import { getAllByRole, getByRole, getByText, queryByRole, queryByText } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it } from "vitest";
import { Avatar, AvatarStack } from "./Avatar";

const people = [{ name: "葵" }, { name: "陸" }, { name: "海" }, { name: "空" }];

/** User initials and grouped overflow. / 利用者の頭文字と表示上限を超えた人数。 */
describe("Avatar and AvatarStack", () => {
  it("shows the first character while exposing the full name", () => {
    const container = document.createElement("div");
    render(<Avatar name="😀 美咲" size={36} color="#0f7c8c" />, container);

    const avatar = getByRole(container, "img", { name: "😀 美咲" });
    expect(avatar.textContent).toBe("😀");
    expect(avatar.style.backgroundColor).toBe("#0f7c8c");
    expect(avatar.style.getPropertyValue("--z-avatar-size")).toBe("36px");
  });

  it("shows the first three people and a collapsed count by default", () => {
    const container = document.createElement("div");
    render(<AvatarStack people={people} />, container);

    const group = getByRole(container, "group", { name: "いまいる人: 葵、陸、海、空" });
    expect(getByRole(group, "img", { name: "葵" }).textContent).toBe("葵");
    expect(getByRole(group, "img", { name: "陸" }).textContent).toBe("陸");
    expect(getByRole(group, "img", { name: "海" }).textContent).toBe("海");
    expect(queryByRole(group, "img", { name: "空" })).toBeNull();
    expect(getByText(group, "+1").textContent).toBe("+1");
  });

  it("shows everyone up to the custom limit and omits an empty overflow", () => {
    const container = document.createElement("div");
    render(<AvatarStack people={people} label="参加者" max={4} />, container);

    const group = getByRole(container, "group", { name: "参加者" });
    expect(getAllByRole(group, "img")).toHaveLength(4);
    expect(queryByText(group, /^\+/)).toBeNull();
  });
});
