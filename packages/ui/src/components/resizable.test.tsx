/**
 * react-resizable-panels v4 は separator の `aria-orientation` に separator 自身の見た目の向きを設定する
 * (左右分割なら `vertical` の細い縦線)。旧実装は逆に解釈して全幅化し、両パネルが幅 0 に潰れた(issue #1036)。
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "./resizable";

// jsdom には ResizeObserver が無く、react-resizable-panels がマウント時に
// 要求するため最小スタブを入れる。
// jsdom lacks ResizeObserver, which react-resizable-panels requires on mount.
beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

function renderGroup(direction: "horizontal" | "vertical") {
  const { container } = render(
    <ResizablePanelGroup direction={direction}>
      <ResizablePanel />
      <ResizableHandle withHandle />
      <ResizablePanel />
    </ResizablePanelGroup>,
  );
  const separator = container.querySelector('[role="separator"]');
  if (!(separator instanceof HTMLElement)) {
    throw new Error("separator not rendered");
  }
  const group = separator.parentElement;
  if (!(group instanceof HTMLElement)) {
    throw new Error("group not rendered");
  }
  return { separator, group };
}

describe("ResizableHandle orientation contract", () => {
  it("left/right split: separator is a thin vertical line (aria-orientation=vertical)", () => {
    const { separator, group } = renderGroup("horizontal");

    // パネルの並びはライブラリがインライン style で制御する（Tailwind 不要）。
    // The library drives panel flow via inline style; no Tailwind class needed.
    expect(group.style.flexDirection).toBe("row");

    // v4 sets the separator's own orientation, not the group's.
    // v4 は group ではなく separator 自身の向きを設定する。
    expect(separator.getAttribute("aria-orientation")).toBe("vertical");

    // 細い縦線であること。全幅化（w-full）すると左右パネルが幅 0 に潰れる。
    // Must stay a 1px-wide line; a full-width separator collapses both panels.
    expect(effectiveClasses(separator)).toContain("w-px");
    expect(effectiveClasses(separator)).not.toContain("w-full");
  });

  it("top/bottom split: separator is a full-width horizontal line (aria-orientation=horizontal)", () => {
    const { separator, group } = renderGroup("vertical");

    // 縦積み（モバイル compose 等）はライブラリのインライン style が担保する。
    // Stacked layout (mobile compose etc.) is guaranteed by the inline style.
    expect(group.style.flexDirection).toBe("column");

    expect(separator.getAttribute("aria-orientation")).toBe("horizontal");

    // 上下分割では全幅 1px 高の横線になる（aria-orientation=horizontal で発火）。
    // The stacked split needs the full-width 1px-high variant to apply.
    expect(effectiveClasses(separator)).toContain("h-px");
    expect(effectiveClasses(separator)).toContain("w-full");
  });
});

function effectiveClasses(separator: HTMLElement): string[] {
  const actual = separator.getAttribute("aria-orientation");
  const result: string[] = [];
  for (const cls of separator.className.split(/\s+/)) {
    const match = cls.match(/^aria-\[orientation=(\w+)\]:(.+)$/);
    if (!match) {
      result.push(cls);
    } else if (match[1] === actual) {
      result.push(match[2]);
    }
  }
  return result;
}
