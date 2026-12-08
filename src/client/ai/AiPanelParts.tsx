import type { HtmlEscapedString } from "hono/utils/html";
import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useLayoutEffect, useRef } from "hono/jsx/dom";
import { renderMarkdown } from "../markdown/renderMarkdown";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { MARK_CLOSE, MARK_OPEN, composeText, draftInfo, splitAnswer } from "./answer";
import type { AiErrorKind } from "./askAi";
import type { Turn } from "./aiTurn";
import type { AiChat } from "./useAiChat";

const ERROR_TEXT: Record<AiErrorKind, [string, string]> = {
  failed: [
    "答えを作れませんでした。",
    "時間をおいて、もう一度お試しください。この失敗は今日の回数に数えません。",
  ],
  refused: [
    "この依頼には答えられませんでした。",
    "依頼を変えて、もう一度お試しください。この失敗は今日の回数に数えません。",
  ],
  unavailable: ["今は AI を使えません。", "しばらくしてから、もう一度お試しください。"],
  tooLarge: [
    "このページは大きすぎて送れません。",
    "ページを分けるか、短くしてから、もう一度お試しください。この失敗は今日の回数に数えません。",
  ],
  limit: ["今日はここまでです。", "明日の 0 時(日本時間)から、また使えます。"],
};

export function Banner(props: {
  tone: "ok" | "warn" | "err";
  icon: IconName;
  role: "status" | "alert";
  children: unknown;
}): JSX.Element {
  return (
    <div class={`banner ${props.tone}`} role={props.role}>
      <Icon name={props.icon} />
      {props.children as HtmlEscapedString}
    </div>
  );
}

/** 引用の印(私用領域の文字で挟んだ番号)を、上付きの番号に置き換える。 */
function applyCites(root: HTMLElement): void {
  const pattern = new RegExp(`${MARK_OPEN}([\\d,]+)${MARK_CLOSE}`, "g");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue?.includes(MARK_OPEN)) texts.push(node as Text);
  }
  for (const node of texts) {
    const value = node.nodeValue ?? "";
    const parts: Node[] = [];
    let last = 0;
    for (const match of value.matchAll(pattern)) {
      parts.push(document.createTextNode(value.slice(last, match.index)));
      const sup = document.createElement("sup");
      sup.className = "cite";
      sup.textContent = match[1] ?? "";
      parts.push(sup);
      last = match.index + match[0].length;
    }
    parts.push(document.createTextNode(value.slice(last)));
    node.replaceWith(...parts);
  }
}

function Markdown({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.replaceChildren(renderMarkdown(text));
    applyCites(element);
  }, [text]);
  return <div ref={ref} class="ai-md" />;
}

function SourceChips({ turn, chat, pageId }: { turn: Turn; chat: AiChat; pageId: string }) {
  return (
    <div class="src-chips">
      {turn.cites.map((cite) => (
        <button
          type="button"
          key={cite.n}
          class={cite.pageId === pageId ? "src-chip" : "src-chip other"}
          onClick={() => chat.openCite(turn, cite)}
        >
          <span class="num">{cite.n}</span>
          {cite.title}
        </button>
      ))}
    </div>
  );
}

function DraftActions(props: { turn: Turn; chat: AiChat; readOnly: boolean; online: boolean }) {
  const { turn, chat } = props;
  if (props.readOnly) {
    return (
      <>
        <Button size="sm" icon="copy" onClick={() => void chat.copy(turn)}>
          コピー
        </Button>
        <span class="note">
          {turn.copied ? "コピーしました" : "閲覧のみのため、ページの作成と挿入はできません"}
        </span>
        {turn.copyFailed && (
          <span class="note" role="alert">
            コピーできませんでした
          </span>
        )}
      </>
    );
  }
  const rewrite = (
    <Button
      variant="ghost"
      size="sm"
      icon="retry"
      disabled={!chat.canAsk}
      onClick={() => chat.rewrite(turn)}
    >
      書き直す
    </Button>
  );
  if (turn.created) {
    return (
      <>
        <span class="note">
          <Icon name="check" size={14} /> ページにしました
        </span>
        {rewrite}
      </>
    );
  }
  return (
    <>
      <Button
        variant="primary"
        size="sm"
        icon="page"
        disabled={!props.online || chat.creating}
        onClick={() => void chat.createPage(turn)}
      >
        ページとして作る
      </Button>
      <Button size="sm" onClick={() => chat.insert(turn)}>
        このページに挿入
      </Button>
      {rewrite}
      {chat.partial?.turnId === turn.id && (
        <Button size="sm" icon="copy" onClick={() => void chat.copy(turn)}>
          コピー
        </Button>
      )}
      {turn.inserted && <span class="note">挿入しました</span>}
      {turn.copied && <span class="note">コピーしました</span>}
      {turn.copyFailed && (
        <span class="note" role="alert">
          コピーできませんでした
        </span>
      )}
    </>
  );
}

function DraftCard(props: {
  turn: Turn;
  draft: string;
  chat: AiChat;
  readOnly: boolean;
  online: boolean;
}) {
  const streaming = props.turn.phase === "streaming";
  const info = draftInfo(props.draft);
  return (
    <div class="draft">
      <div class="draft-head">
        <b>下書き · 新しいページ</b>
        <span>{streaming ? "書いています…" : `${info.lines} 行 · リンク ${info.links}`}</span>
      </div>
      <div class="draft-body">
        <Markdown text={props.draft} />
        {streaming && <span class="caret" />}
      </div>
      {!streaming && (
        <div class="draft-actions">
          <DraftActions
            turn={props.turn}
            chat={props.chat}
            readOnly={props.readOnly}
            online={props.online}
          />
        </div>
      )}
    </div>
  );
}

function TurnError({ turn, chat }: { turn: Turn; chat: AiChat }) {
  const [title, detail] = ERROR_TEXT[turn.error ?? "failed"];
  return (
    <>
      <Banner tone="err" icon="alert" role="alert">
        <span>
          <b>{title}</b>
          <br />
          {detail}
        </span>
      </Banner>
      <div>
        <Button
          size="sm"
          icon="retry"
          disabled={!chat.canAsk}
          onClick={() => void chat.send(turn.request, turn.id)}
        >
          もう一度
        </Button>
      </div>
    </>
  );
}

export function TurnView(props: {
  turn: Turn;
  chat: AiChat;
  pageId: string;
  readOnly: boolean;
  online: boolean;
}): JSX.Element {
  const { turn, chat } = props;
  const streaming = turn.phase === "streaming";
  const { reply, draft } = splitAnswer(composeText(turn.parts), streaming);
  return (
    <div class="ai-turn">
      <div class="ai-ask">{turn.request}</div>
      {streaming && reply === "" && draft === null && (
        <p class="thinking" role="status">
          考えています…
        </p>
      )}
      {(reply !== "" || turn.cites.length > 0) && (
        <div class="ai-answer">
          {reply !== "" && <Markdown text={reply} />}
          {streaming && draft === null && <span class="caret" />}
          {turn.cites.length > 0 && <SourceChips turn={turn} chat={chat} pageId={props.pageId} />}
        </div>
      )}
      {draft !== null && (
        <DraftCard
          turn={turn}
          draft={draft}
          chat={chat}
          readOnly={props.readOnly}
          online={props.online}
        />
      )}
      {turn.phase === "error" && <TurnError turn={turn} chat={chat} />}
    </div>
  );
}
