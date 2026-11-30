// @vitest-environment happy-dom
import { fireEvent, getByLabelText, getByRole, getByText } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextField } from "./TextField";

function attach() {
  const container = document.createElement("div");
  document.body.append(container);
  return container;
}

afterEach(() => document.body.replaceChildren());

/** Explicit field labeling and native input. / 入力欄とラベルの関連付けとネイティブ入力。 */
describe("TextField", () => {
  it("connects the label to its input and reports typed input", () => {
    const container = attach();
    const onInput = vi.fn((event: Event) => (event.target as HTMLInputElement).value);
    render(
      <TextField
        id="title"
        label="タイトル"
        placeholder="新規ページ"
        value="下書き"
        onInput={onInput}
      />,
      container,
    );
    const field = getByRole<HTMLInputElement>(container, "textbox", { name: "タイトル" });

    expect(field.value).toBe("下書き");
    expect(field.placeholder).toBe("新規ページ");
    expect(field.type).toBe("text");
    expect(getByText(container, "タイトル").getAttribute("for")).toBe("title");
    fireEvent.input(field, { target: { value: "日記" } });
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveReturnedWith("日記");
  });

  it("visually hides the label without removing the accessible name", () => {
    const container = attach();
    render(
      <TextField id="secret" label="パスワード" type="password" hideLabel required />,
      container,
    );

    const field = getByLabelText<HTMLInputElement>(container, "パスワード");
    expect(field.type).toBe("password");
    expect(field.required).toBe(true);
    expect(getByText(container, "パスワード").classList.contains("z-visually-hidden")).toBe(true);
  });
});
