import type { Editor } from "@tiptap/core";
import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useEffect, useLayoutEffect, useRef, useState } from "hono/jsx/dom";
import type { ConnectionsResponse } from "../../shared/types";
import { Icon, type IconName } from "../ui/Icon";
import { IconButton } from "../ui/IconButton";
import { Banner, TurnView } from "./AiPanelParts";
import { useAiChat, type AiChat, type AiPanelDeps } from "./useAiChat";
import "./AiPanel.css";

export type { AiPanelDeps };

export interface AiPanelProps {
  pageId: string;
  noteId: string;
  pageTitle: string;
  readOnly: boolean;
  online: boolean;
  connections: ConnectionsResponse | undefined;
  getEditor: () => Editor | null;
  onClose: () => void;
  deps?: Partial<AiPanelDeps>;
}

const REQUEST_MAX = 2_000;

const STARTERS: {
  icon: IconName;
  label: string;
  hint: string;
  action: "send" | "fill" | "focus";
}[] = [
  { icon: "summary", label: "このページを 3 行にまとめて", hint: "要点だけを短く", action: "send" },
  {
    icon: "draft",
    label: "このページをもとに、新しいページを下書きして",
    hint: "例: [1日目の行程] を書いて",
    action: "fill",
  },
  {
    icon: "question",
    label: "このページについて質問する",
    hint: "例: 予約がまだのものは?",
    action: "focus",
  },
];

function Banners({ chat, online }: { chat: AiChat; online: boolean }) {
  const { created } = chat;
  return (
    <>
      {!online && (
        <Banner tone="warn" icon="offline" role="status">
          <span>
            <b>オフラインのため、AI は使えません。</b>
            <br />
            つながると、そのまま使えます。ページの編集はこの端末に保存されます。
          </span>
        </Banner>
      )}
      {online && chat.limitReached && (
        <Banner tone="warn" icon="clock" role="status">
          <span>
            <b>今日はここまでです({chat.usage?.limit} 回)。</b>
            <br />
            明日の 0 時(日本時間)から、また使えます。今までの下書きは、閉じるまでこのまま使えます。
          </span>
        </Banner>
      )}
      {created && (
        <Banner tone="ok" icon="check" role="status">
          <span>「{created.title}」を作り、このページからリンクしました</span>
          <a href={`/notes/${encodeURIComponent(created.id)}`}>開く</a>
        </Banner>
      )}
      {chat.partial && (
        <Banner tone="err" icon="alert" role="alert">
          <span>
            <b>ページは作りましたが、下書きを書き込めませんでした。</b>
            <br />
            下書きはこのパネルに残っています。コピーして貼り付けてください。
          </span>
          <a href={`/notes/${encodeURIComponent(chat.partial.id)}`}>開く</a>
        </Banner>
      )}
      {chat.createFailed && (
        <Banner tone="err" icon="alert" role="alert">
          <span>
            <b>ページを作れませんでした。</b>
            <br />
            時間をおいて、もう一度お試しください。
          </span>
        </Banner>
      )}
    </>
  );
}

function Starters(props: { chat: AiChat; connected: number; fill: (text: string) => void }) {
  const { chat } = props;
  return (
    <>
      <p class="intro">
        {props.connected > 0
          ? `このページと、つながっている ${props.connected} ページ`
          : "このページ"}
        だけを根拠に答えます。根拠にした行には番号を付けます。
      </p>
      <div class="starters">
        {STARTERS.map((starter) => (
          <button
            type="button"
            class="starter"
            key={starter.label}
            disabled={!chat.canAsk}
            onClick={() => {
              if (starter.action === "send") void chat.send(starter.label);
              else props.fill(starter.action === "fill" ? starter.label : "");
            }}
          >
            <Icon name={starter.icon} />
            <span>
              {starter.label}
              <small>{starter.hint}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

function placeholderOf(online: boolean, chat: AiChat): string {
  if (!online) return "オフラインのため使えません";
  if (chat.limitReached) return "今日はここまでです";
  if (chat.busy) return "書き終わるまでお待ちください";
  return "続けて頼む(例: 2 日目も書いて)";
}

function AskForm(props: {
  chat: AiChat;
  online: boolean;
  pageTitle: string;
  input: string;
  setInput: (text: string) => void;
  textareaRef: { current: HTMLTextAreaElement | null };
}) {
  const { chat, input } = props;
  const disabled = !props.online || chat.limitReached;
  const submit = () => {
    const request = input.trim();
    if (request === "" || !chat.canAsk) return;
    props.setInput("");
    void chat.send(request);
  };
  return (
    <form
      class="ai-form"
      data-disabled={disabled ? "" : undefined}
      onSubmit={(event: Event) => event.preventDefault()}
    >
      <div class="ctx">
        <span>
          <Icon name="page" size={12} />
          {props.pageTitle}
        </span>
        {chat.connected > 0 && (
          <span>
            <Icon name="link" size={12} />
            つながる {chat.connected} ページ
          </span>
        )}
      </div>
      <textarea
        ref={props.textareaRef}
        rows={2}
        aria-label="AI への依頼"
        placeholder={placeholderOf(props.online, chat)}
        disabled={disabled || chat.busy}
        value={input}
        maxLength={REQUEST_MAX}
        onInput={(event: Event) => props.setInput((event.target as HTMLTextAreaElement).value)}
        onKeyDown={(event: KeyboardEvent) => {
          if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <div class="ai-foot">
        <span>
          このノートの、読めるページだけを根拠にします
          {props.online && chat.usage ? ` · 今日あと ${chat.usage.remaining} 回` : ""}
        </span>
        {chat.busy ? (
          <button type="button" class="send stop" aria-label="止める" onClick={chat.stop}>
            <Icon name="stop" size={14} />
          </button>
        ) : (
          <button
            type="button"
            class="send"
            aria-label="送る"
            onClick={submit}
            disabled={disabled || input.trim() === ""}
          >
            <Icon name="arrowUp" size={16} />
          </button>
        )}
      </div>
    </form>
  );
}

/** ヘッダーがスクロールで見えなくなるぶん、パネルの高さを増やして画面の下まで使う。 */
function useStickyHeight(asideRef: { current: HTMLElement | null }): void {
  useEffect(() => {
    const aside = asideRef.current;
    const layout = aside?.parentElement;
    if (!aside || !layout) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      aside.style.setProperty("--ai-top", `${Math.max(0, layout.getBoundingClientRect().top)}px`);
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [asideRef]);
}

export function AiPanel(props: AiPanelProps): JSX.Element {
  const chat = useAiChat(props);
  const [input, setInput] = useState("");
  const asideRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useStickyHeight(asideRef);
  useEffect(() => {
    if (chat.restored) setInput(chat.restored.text);
  }, [chat.restored]);
  // 答えは同じパーツに文字が足されて伸びるので、パーツの数ではなく更新のたびに追う。
  const lastTurn = chat.turns.at(-1);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
  }, [chat.turns.length, lastTurn]);

  return (
    <aside class="ai-panel" aria-label="AI と書く" ref={asideRef}>
      <div class="ai-head">
        <strong>
          <span class="ai-badge">
            <Icon name="pen" size={16} />
          </span>
          AI と書く
        </strong>
        <IconButton icon="close" label="AI を閉じる" onClick={props.onClose} />
      </div>
      <div class="ai-body" ref={bodyRef}>
        <Banners chat={chat} online={props.online} />
        {chat.turns.length === 0 && props.online && (
          <Starters
            chat={chat}
            connected={chat.connected}
            fill={(text) => {
              if (text) setInput(text);
              textareaRef.current?.focus();
            }}
          />
        )}
        {chat.turns.map((turn) => (
          <TurnView
            key={turn.id}
            turn={turn}
            chat={chat}
            pageId={props.pageId}
            readOnly={props.readOnly}
            online={props.online}
          />
        ))}
      </div>
      <AskForm
        chat={chat}
        online={props.online}
        pageTitle={props.pageTitle}
        input={input}
        setInput={setInput}
        textareaRef={textareaRef}
      />
    </aside>
  );
}
