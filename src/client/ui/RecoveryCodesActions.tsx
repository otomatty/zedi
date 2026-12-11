import { useEffect, useRef, useState } from "hono/jsx/dom";
import type { HtmlEscapedString } from "hono/utils/html";
import { createRecoveryCodesFile } from "../lib/recoveryCodesFile";
import { Button } from "./Button";

function downloadCodes(codes: readonly string[]) {
  const { name, text } = createRecoveryCodesFile(codes, new Date());
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function RecoveryCodesActions({
  codes,
  testId,
}: {
  codes: readonly string[];
  testId: string;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = () => {
    navigator.clipboard?.writeText(codes.join("\n")).then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 2000);
      },
      () => {
        // コピーは補助機能なので、クリップボードが使えないときは何もしない。
      },
    );
  };

  return (
    <div class="recovery-actions">
      <Button
        size="sm"
        icon={copied ? "check" : "copy"}
        onClick={copy}
        data-testid={`${testId}-copy`}
      >
        {copied ? "コピーしました" : "コピー"}
      </Button>
      <Button
        size="sm"
        icon="download"
        onClick={() => downloadCodes(codes)}
        data-testid={`${testId}-download`}
      >
        ダウンロード
      </Button>
    </div>
  );
}
