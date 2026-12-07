// @vitest-environment happy-dom
import { fireEvent, getByRole } from "@testing-library/dom";
import { render } from "hono/jsx/dom";
import { describe, expect, it, vi } from "vitest";
import { ImageUploading } from "./ImageUploading";

function mount(progress: number | null, onCancel = vi.fn()) {
  const root = document.createElement("div");
  render(<ImageUploading previewUrl="blob:x" progress={progress} onCancel={onCancel} />, root);
  return { root, onCancel };
}

describe("ImageUploading", () => {
  it("shows the local preview and the percentage", () => {
    const { root } = mount(0.624);
    expect(root.querySelector("img")?.getAttribute("src")).toBe("blob:x");
    expect(getByRole(root, "status").textContent).toContain("アップロード中 62%");
    expect(root.querySelector<HTMLElement>(".upload-track span")?.style.width).toBe("62%");
  });

  it("caps the percentage at 100", () => {
    expect(getByRole(mount(1.7).root, "status").textContent).toContain("100%");
  });

  it("shows an indeterminate bar without a number when progress is unknown", () => {
    const { root } = mount(null);
    expect(getByRole(root, "status").textContent).toContain("アップロード中…");
    expect(root.querySelector("[data-indeterminate]")).not.toBeNull();
  });

  it("lets the user stop the upload", () => {
    const { root, onCancel } = mount(0.2);
    fireEvent.click(getByRole(root, "button", { name: "アップロードをやめる" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
