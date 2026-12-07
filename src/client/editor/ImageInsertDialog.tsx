import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useEffect, useId, useRef, useState } from "hono/jsx/dom";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { ToggleGroup } from "../ui/ToggleGroup";
import {
  IMAGE_ACCEPT,
  URL_HELP,
  URL_LOAD_FAILED,
  formatSize,
  imageFileError,
  imageUrlError,
} from "./imageRules";
import type { ImageInput } from "./imageUpload";
import "./ImageInsertDialog.css";

type Tab = "file" | "url";

const FORMAT_LABEL: Record<string, string> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/gif": "GIF",
  "image/webp": "WebP",
};

interface ImageInsertDialogProps {
  mode: "insert" | "replace";
  onClose: () => void;
  onSubmit: (input: ImageInput) => void;
}

const wording = {
  insert: { title: "画像を挿入", submit: "挿入" },
  replace: { title: "画像を置き換え", submit: "置き換え" },
} as const;

export function ImageInsertDialog({
  mode,
  onClose,
  onSubmit,
}: ImageInsertDialogProps): JSX.Element {
  const id = useId();
  const [tab, setTab] = useState<Tab>("file");
  const [selection, setSelection] = useState<{ file: File; previewUrl: string } | null>(null);
  const selectionRef = useRef(selection);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [url, setUrl] = useState("");
  const [urlBroken, setUrlBroken] = useState(false);
  const [alt, setAlt] = useState("");
  const text = wording[mode];

  const select = (file: File | null) => {
    if (selectionRef.current) URL.revokeObjectURL(selectionRef.current.previewUrl);
    selectionRef.current = file && { file, previewUrl: URL.createObjectURL(file) };
    setSelection(selectionRef.current);
  };
  useEffect(
    () => () => {
      if (selectionRef.current) URL.revokeObjectURL(selectionRef.current.previewUrl);
    },
    [],
  );
  const chosen = selection?.file ?? null;
  const previewUrl = selection?.previewUrl ?? null;

  const take = (files: FileList | File[] | null | undefined) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    const errors: string[] = [];
    let usable: File | null = null;
    for (const file of list) {
      const error = imageFileError(file);
      if (error) errors.push(error);
      else usable ??= file;
    }
    setFileErrors(errors);
    select(usable);
  };

  const trimmedUrl = url.trim();
  const urlError = trimmedUrl === "" ? null : imageUrlError(trimmedUrl);
  const urlValid = trimmedUrl !== "" && urlError === null;
  const ready = tab === "file" ? chosen !== null : urlValid && !urlBroken;
  const showAlt = mode === "insert" && (tab === "file" ? chosen !== null : urlValid);

  const submit = () => {
    if (!ready) return;
    const trimmedAlt = alt.trim();
    if (tab === "file" && chosen) onSubmit({ kind: "file", file: chosen, alt: trimmedAlt });
    else if (tab === "url") onSubmit({ kind: "url", url: trimmedUrl, alt: trimmedAlt });
  };

  return (
    <Dialog
      open
      title={text.title}
      description="最初の画像がページカードのサムネイルになります"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>キャンセル</Button>
          <Button variant="primary" disabled={!ready} onClick={submit}>
            {text.submit}
          </Button>
        </>
      }
    >
      <div class="image-dialog-body">
        <ToggleGroup<Tab>
          label="画像の入れ方"
          value={tab}
          onChange={setTab}
          options={[
            { value: "file", label: "ファイル", icon: "upload" },
            { value: "url", label: "URL", icon: "link" },
          ]}
        />
        {tab === "file" && (
          <FileTab
            chosen={chosen}
            previewUrl={previewUrl}
            errors={fileErrors}
            onTake={take}
            onReset={() => {
              select(null);
              setFileErrors([]);
            }}
          />
        )}
        {tab === "url" && (
          <UrlTab
            id={id}
            url={url}
            error={urlError}
            valid={urlValid}
            broken={urlBroken}
            onInput={(value) => {
              setUrl(value);
              setUrlBroken(false);
            }}
            onBroken={() => setUrlBroken(true)}
          />
        )}
        {showAlt && (
          <div>
            <label class="image-dialog-label" for={`${id}-alt`}>
              代替テキスト <em>（任意）</em>
            </label>
            <input
              id={`${id}-alt`}
              class="z-text-field-input image-dialog-input"
              value={alt}
              autocomplete="off"
              placeholder={tab === "url" ? "例: 東福寺の通天橋" : undefined}
              onInput={(event: Event) => setAlt((event.currentTarget as HTMLInputElement).value)}
            />
            <div class="image-dialog-help">画像が表示できないときや、読み上げで使われます</div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

interface FileTabProps {
  chosen: File | null;
  previewUrl: string | null;
  errors: string[];
  onTake: (files: FileList | File[] | null | undefined) => void;
  onReset: () => void;
}

function FileTab({ chosen, previewUrl, errors, onTake, onReset }: FileTabProps): JSX.Element {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      {chosen ? (
        <div class="image-dialog-chosen">
          {previewUrl && <img src={previewUrl} alt="" />}
          <div>
            <strong>{chosen.name}</strong>
            <small>
              {FORMAT_LABEL[chosen.type] ?? chosen.type} ・ {formatSize(chosen.size)}
            </small>
          </div>
          <IconButton icon="close" label="選び直す" onClick={onReset} />
        </div>
      ) : (
        <div
          class="image-dialog-dropzone"
          onDragOver={(event: DragEvent) => event.preventDefault()}
          onDrop={(event: DragEvent) => {
            event.preventDefault();
            onTake(event.dataTransfer?.files);
          }}
        >
          <span class="image-dialog-drop-icon">
            <Icon name="image" size={22} />
          </span>
          <strong>画像をここにドロップ</strong>
          <span>または</span>
          <Button size="sm" onClick={() => picker.current?.click()}>
            ファイルを選ぶ
          </Button>
          <span class="image-dialog-limit">PNG・JPEG・GIF・WebP、10 MB まで</span>
        </div>
      )}
      <input
        ref={picker}
        type="file"
        class="z-visually-hidden"
        aria-label="画像ファイル"
        accept={IMAGE_ACCEPT}
        multiple
        tabindex={-1}
        onInput={(event: Event) => {
          const input = event.currentTarget as HTMLInputElement;
          onTake(input.files);
          input.value = "";
        }}
      />
      {errors.length > 0 ? (
        <p class="image-dialog-band" data-tone="danger" role="alert">
          <Icon name="info" />
          <span>
            {errors.map((message) => (
              <span key={message} class="image-dialog-line">
                {message}
              </span>
            ))}
          </span>
        </p>
      ) : (
        !chosen && (
          <p class="image-dialog-band">
            <Icon name="info" />
            <span>
              エディタに直接ドラッグ＆ドロップや、コピーした画像の貼り付け（⌘V）でも入れられます
            </span>
          </p>
        )
      )}
    </>
  );
}

interface UrlTabProps {
  id: string;
  url: string;
  error: string | null;
  valid: boolean;
  broken: boolean;
  onInput: (value: string) => void;
  onBroken: () => void;
}

function UrlTab({ id, url, error, valid, broken, onInput, onBroken }: UrlTabProps): JSX.Element {
  const trimmedUrl = url.trim();
  return (
    <>
      <div>
        <label class="image-dialog-label" for={`${id}-url`}>
          画像の URL
        </label>
        <input
          id={`${id}-url`}
          class="z-text-field-input image-dialog-input"
          value={url}
          autofocus
          autocomplete="off"
          inputMode="url"
          aria-invalid={error || broken ? "true" : undefined}
          onInput={(event: Event) => {
            onInput((event.currentTarget as HTMLInputElement).value);
          }}
        />
        {error || broken ? (
          <div class="image-dialog-help" data-error role="alert">
            {error ?? URL_LOAD_FAILED}
          </div>
        ) : (
          <div class="image-dialog-help">{URL_HELP}</div>
        )}
      </div>
      {valid && !broken && (
        <div class="image-dialog-url-preview">
          <img key={trimmedUrl} src={trimmedUrl} alt="" onError={onBroken} />
        </div>
      )}
    </>
  );
}
