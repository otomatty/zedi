import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";

interface ImageUploadingProps {
  previewUrl: string;
  // 0〜1。取れないときは null で、数字を出さない。
  progress: number | null;
  onCancel: () => void;
}

export function ImageUploading({
  previewUrl,
  progress,
  onCancel,
}: ImageUploadingProps): JSX.Element {
  const percent = progress === null ? null : Math.min(100, Math.round(progress * 100));
  return (
    <>
      <img src={previewUrl} alt="" />
      <div class="upload-bar" role="status">
        <Icon name="upload" />
        <span>{percent === null ? "アップロード中…" : `アップロード中 ${percent}%`}</span>
        <span class="upload-track" data-indeterminate={percent === null ? "" : undefined}>
          <span style={percent === null ? undefined : { width: `${percent}%` }} />
        </span>
        <IconButton icon="close" label="アップロードをやめる" onClick={onCancel} />
      </div>
    </>
  );
}
