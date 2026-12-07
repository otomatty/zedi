import type { HtmlEscapedString } from "hono/utils/html";
export function WikiLinkChip(props: {
  title: string;
  targetId: string | null;
}): HtmlEscapedString | Promise<HtmlEscapedString> {
  return props.targetId ? (
    <a class="wiki-chip" href={`/notes/${props.targetId}`}>
      {props.title}
    </a>
  ) : (
    <span class="wiki-chip ghost">{props.title}</span>
  );
}
