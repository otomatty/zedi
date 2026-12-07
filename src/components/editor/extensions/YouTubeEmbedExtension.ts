import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { YouTubeEmbedNodeView } from "../YouTubeEmbedNodeView";

export interface YouTubeEmbedOptions {
  HTMLAttributes: Record<string, unknown>;
}

const YOUTUBE_VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

export function buildYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube.com/embed/${videoId}`;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    youtubeEmbed: {
      insertYouTubeEmbed: (attrs: { videoId: string }) => ReturnType;
    };
  }
}

/** スキーマには `videoId` のみ保持し、埋め込み URL は常に `videoId` から導出する。 */
export const YouTubeEmbed = Node.create<YouTubeEmbedOptions>({
  name: "youtubeEmbed",

  group: "block",

  atom: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      videoId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-video-id") || null,
        renderHTML: (attributes) =>
          attributes.videoId ? { "data-video-id": attributes.videoId } : {},
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="youtube-embed"]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const videoId = HTMLAttributes["data-video-id"] as string | undefined;
    const embedSrc = videoId ? buildYouTubeEmbedUrl(videoId) : "";
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": "youtube-embed",
      }),
      [
        "iframe",
        {
          src: embedSrc,
          style: "border:0",
          allowfullscreen: true,
          allow:
            "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
        },
      ],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(YouTubeEmbedNodeView);
  },

  addCommands() {
    return {
      insertYouTubeEmbed:
        ({ videoId }) =>
        ({ commands }) => {
          // videoId のバリデーション / Validate videoId format
          if (!videoId || !YOUTUBE_VIDEO_ID_PATTERN.test(videoId)) {
            return false;
          }
          return commands.insertContent({
            type: this.name,
            attrs: { videoId },
          });
        },
    };
  },
});
