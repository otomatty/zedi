// @vitest-environment happy-dom
import { fireEvent, getByRole, getByTestId, queryByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { afterEach, expect, it, vi } from "vitest";
import { RecoveryCodesActions } from "./RecoveryCodesActions";

const codes = ["FIRST-CODE", "SECOND-CODE"];
const testId = "saved-codes";
const root = document.createElement("div");

function mount() {
  document.body.append(root);
  render(<RecoveryCodesActions codes={codes} testId={testId} />, root);
}

function stubClipboard(clipboard: { writeText: (text: string) => Promise<void> } | undefined) {
  vi.stubGlobal("navigator", { clipboard });
}

afterEach(() => {
  render(null, root);
  root.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("copies the codes and restores the label after two seconds", async () => {
  vi.useFakeTimers();
  const writeText = vi.fn(async () => {});
  stubClipboard({ writeText });
  mount();

  fireEvent.click(getByTestId(root, "saved-codes-copy"));
  await vi.advanceTimersByTimeAsync(1999);
  expect(writeText).toHaveBeenCalledWith("FIRST-CODE\nSECOND-CODE");
  expect(getByRole(root, "button", { name: "コピーしました" })).toBeTruthy();
  await vi.advanceTimersByTimeAsync(1);
  expect(getByRole(root, "button", { name: "コピー" })).toBeTruthy();
});

it("gives the second copy its own two seconds of feedback", async () => {
  vi.useFakeTimers();
  const writeText = vi.fn(async () => {});
  stubClipboard({ writeText });
  mount();

  fireEvent.click(getByRole(root, "button", { name: "コピー" }));
  await vi.advanceTimersByTimeAsync(1000);
  fireEvent.click(getByRole(root, "button", { name: "コピーしました" }));
  await vi.advanceTimersByTimeAsync(1000);
  expect(writeText).toHaveBeenCalledTimes(2);
  expect(getByRole(root, "button", { name: "コピーしました" })).toBeTruthy();
  await vi.advanceTimersByTimeAsync(999);
  expect(getByRole(root, "button", { name: "コピーしました" })).toBeTruthy();
  await vi.advanceTimersByTimeAsync(1);
  expect(getByRole(root, "button", { name: "コピー" })).toBeTruthy();
});

it.each([
  [
    "denied",
    {
      writeText: vi.fn(async () => {
        throw new Error("Clipboard denied");
      }),
    },
  ],
  ["unavailable", undefined],
] as const)("leaves the copy label unchanged when the clipboard is %s", async (_, clipboard) => {
  vi.useFakeTimers();
  stubClipboard(clipboard);
  mount();

  expect(() =>
    (getByRole(root, "button", { name: "コピー" }) as HTMLButtonElement).click(),
  ).not.toThrow();
  await vi.advanceTimersByTimeAsync(0);
  expect(queryByRole(root, "button", { name: "コピーしました" })).toBeNull();
  expect(getByRole(root, "button", { name: "コピー" })).toBeTruthy();
});

it("adds the download link for the click and then removes it", () => {
  const objectUrl = "blob:recovery-codes";
  vi.spyOn(URL, "createObjectURL").mockReturnValue(objectUrl);
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const clicked: HTMLAnchorElement[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    expect(this.isConnected).toBe(true);
    expect(this.getAttribute("href")).toBe(objectUrl);
    expect(this.download).toMatch(/\.txt$/);
    clicked.push(this);
  });
  mount();

  fireEvent.click(getByTestId(root, "saved-codes-download"));
  expect(clicked).toHaveLength(1);
  expect(clicked[0]?.isConnected).toBe(false);
  expect(revoke).toHaveBeenCalledWith(objectUrl);
});
