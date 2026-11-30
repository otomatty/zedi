import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";

/** A segment of a page preview, with its link state when known. */
export type Segment = { text: string; kind?: "text" | "link" | "missing" };

/** Page details and status shown on a card. */
export interface PageCardProps {
  href: string;
  title: string;
  variant?: "page" | "bridge" | "missing";
  excerpt?: string | Segment[];
  thumbnailUrl?: string | null;
  pinned?: boolean;
  editingBy?: { name: string; color?: string } | null;
  pending?: boolean;
}

function CardMarker({
  editingBy,
  pinned,
  pending,
}: Pick<PageCardProps, "editingBy" | "pinned" | "pending">) {
  if (editingBy) {
    return (
      <span class="z-card-marker z-card-marker-editing">
        <Avatar {...editingBy} size={22} label={`${editingBy.name} が編集中`} />
      </span>
    );
  }
  if (pinned) {
    return (
      <span class="z-card-marker z-card-marker-pin" role="img" aria-label="ピン留め">
        <Icon name="pin" size={14} />
      </span>
    );
  }
  if (pending) {
    return (
      <span
        class="z-card-marker z-card-marker-pending"
        role="img"
        aria-label="この端末だけに保存"
      />
    );
  }
  return null;
}

/** Links to a page with a preview and its most relevant status marker. / プレビューと優先度の高い状態を添えたページへのリンク。 */
export function PageCard({
  href,
  title,
  variant = "page",
  excerpt,
  thumbnailUrl,
  pinned,
  editingBy,
  pending,
}: PageCardProps): JSX.Element {
  const thumbnail = variant === "page" ? thumbnailUrl : null;
  const showExcerpt = variant === "page" && !thumbnail && excerpt;
  return (
    <a class="z-card" href={href} data-variant={variant}>
      {thumbnail && <img class="z-card-thumbnail" src={thumbnail} alt="" />}
      <div class="z-card-content">
        <span class="z-card-title z-clamp-2">{title}</span>
        {showExcerpt && (
          <p class="z-card-excerpt z-clamp-6">
            {typeof excerpt === "string"
              ? excerpt
              : excerpt?.map((segment, index) => (
                  <span key={index} class={`z-card-segment-${segment.kind ?? "text"}`}>
                    {segment.text}
                  </span>
                ))}
          </p>
        )}
      </div>
      <CardMarker editingBy={editingBy} pinned={pinned} pending={pending} />
    </a>
  );
}
