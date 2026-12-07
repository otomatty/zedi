import Image, { type ImageOptions } from "@tiptap/extension-image";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { InputRule } from "@tiptap/core";
import { ImageNodeView } from "../ImageNodeView.tsx";
import { gyazoToImageUrl } from "../utils/urlTransform";

/** 認証が必要な URL（例: `/api/media/:id`）を blob URL などの表示可能な URL に変換する。 */
export type GetAuthenticatedImageUrl = (url: string) => Promise<string | null>;

export interface StorageImageOptions extends ImageOptions {
  getProviderLabel?: (providerId?: string | null) => string | null;
  canDeleteFromStorage?: (providerId?: string | null) => boolean;
  onDeleteFromStorage?: (url: string, providerId?: string | null) => Promise<void>;
  onCopyUrl?: (url: string) => void;
  onOpenUrl?: (url: string) => void;
  getAuthenticatedImageUrl?: GetAuthenticatedImageUrl;
}

export const StorageImage = Image.extend<StorageImageOptions>({
  addOptions(): StorageImageOptions {
    // `this.parent` is always defined for an extended extension at runtime, so
    // the spread supplies the required `ImageOptions` fields (inline / allowBase64
    // / resize). Cast narrows the optional-chained `... | undefined` away.
    const parentOptions = this.parent?.() as StorageImageOptions;
    return {
      ...parentOptions,
      HTMLAttributes: {},
      getProviderLabel: undefined,
      canDeleteFromStorage: undefined,
      onDeleteFromStorage: undefined,
      onCopyUrl: undefined,
      onOpenUrl: undefined,
      getAuthenticatedImageUrl: undefined,
    };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      storageProviderId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-storage-provider") || null,
        renderHTML: (attributes) =>
          attributes.storageProviderId
            ? { "data-storage-provider": attributes.storageProviderId }
            : {},
      },
    };
  },

  addInputRules() {
    return [
      // 通常の画像 URL / Standard image URLs
      new InputRule({
        find: /(https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp|svg|bmp|ico)(\?[^\s]*)?)$/i,
        handler: ({ state, range, match }) => {
          const imageUrl = match[1];
          const { tr } = state;
          tr.replaceWith(
            range.from,
            range.to,
            this.type.create({
              src: imageUrl,
              alt: imageUrl.split("/").pop() || "image",
              title: imageUrl,
            }),
          );
        },
      }),
      // Gyazo パーマリンク / Gyazo permalink → image
      new InputRule({
        find: /(https?:\/\/gyazo\.com\/[a-f0-9]{32})$/i,
        handler: ({ state, range, match }) => {
          const originalUrl = match[1];
          const imageUrl = gyazoToImageUrl(originalUrl);
          if (!imageUrl) return;
          const { tr } = state;
          tr.replaceWith(
            range.from,
            range.to,
            this.type.create({
              src: imageUrl,
              alt: "Gyazo image",
              title: originalUrl,
            }),
          );
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView);
  },
});
