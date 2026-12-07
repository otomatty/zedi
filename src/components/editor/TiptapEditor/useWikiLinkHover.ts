import { useState, useEffect, useRef, useCallback } from "react";
import type { Editor } from "@tiptap/core";

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 200;
const TYPING_SUPPRESS_MS = 500;
const LONG_PRESS_MS = 500;

function isWithinTypingSuppressWindow(
  editor: Editor | null,
  lastKeyTimeRef: React.MutableRefObject<number>,
): boolean {
  return !!(editor?.isEditable && Date.now() - lastKeyTimeRef.current < TYPING_SUPPRESS_MS);
}

export interface HoverTarget {
  title: string;
  exists: boolean;
  referenced: boolean;
  rect: DOMRect;
}

export interface UseWikiLinkHoverResult {
  target: HoverTarget | null;
  isVisible: boolean;
  cardRef: React.RefObject<HTMLDivElement | null>;
  closeCard: () => void;
  handleCardMouseEnter: () => void;
  handleCardMouseLeave: () => void;
}

// oxlint-disable-next-line max-lines-per-function -- Mouse/touch delegation, timers, and typing suppression are kept in one hook for readability.
export function useWikiLinkHover(
  editor: Editor | null,
  editorContainerRef: React.RefObject<HTMLDivElement | null>,
): UseWikiLinkHoverResult {
  const [target, setTarget] = useState<HoverTarget | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | undefined>(undefined);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const currentElementRef = useRef<HTMLElement | null>(null);
  const lastKeyTimeRef = useRef(0);
  const longPressTimerRef = useRef<number | undefined>(undefined);
  /** 長押しでカードを開いた直後の合成 click をナビゲーションへ伝播させない */
  const suppressNextWikiLinkClickAfterLongPressRef = useRef(false);

  const closeCard = useCallback(() => {
    clearTimeout(openTimerRef.current);
    clearTimeout(closeTimerRef.current);
    clearTimeout(longPressTimerRef.current);
    suppressNextWikiLinkClickAfterLongPressRef.current = false;
    setIsVisible(false);
    setTarget(null);
    currentElementRef.current = null;
  }, []);

  const openCard = useCallback((el: HTMLElement) => {
    const title = el.getAttribute("data-title");
    if (!title) return;
    const exists = el.getAttribute("data-exists") === "true";
    const referenced = el.getAttribute("data-referenced") === "true";
    const rect = el.getBoundingClientRect();
    setTarget({ title, exists, referenced, rect });
    setIsVisible(true);
  }, []);

  // 入力中はカードを非表示にする / Suppress card during active typing
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onKeyDown = () => {
      lastKeyTimeRef.current = Date.now();
      clearTimeout(openTimerRef.current);
      clearTimeout(longPressTimerRef.current);
      currentElementRef.current = null;
      if (isVisible) closeCard();
    };
    dom.addEventListener("keydown", onKeyDown);
    return () => dom.removeEventListener("keydown", onKeyDown);
  }, [editor, isVisible, closeCard]);

  // スクロール時にカードを閉じる / Close on scroll
  useEffect(() => {
    if (!isVisible) return;
    const onScroll = () => closeCard();
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [isVisible, closeCard]);

  // マウスホバー＋タッチ長押しのイベント委譲 / Mouse hover + touch long-press event delegation
  useEffect(() => {
    const container = editorContainerRef.current;
    if (!container) return;

    const onMouseOver = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest("[data-wiki-link]") as HTMLElement | null;
      if (el && el !== currentElementRef.current) {
        clearTimeout(closeTimerRef.current);
        clearTimeout(openTimerRef.current);
        if (isWithinTypingSuppressWindow(editor, lastKeyTimeRef)) return;
        currentElementRef.current = el;
        openTimerRef.current = window.setTimeout(() => {
          if (isWithinTypingSuppressWindow(editor, lastKeyTimeRef)) {
            currentElementRef.current = null;
            return;
          }
          openCard(el);
        }, OPEN_DELAY_MS);
      } else if (el && el === currentElementRef.current) {
        // ホバーカードから同じ WikiLink へ戻ったとき、カード側 mouseleave で開始した閉じタイマーを止める。
        // Cancel close timer started from the card when the pointer returns to the same wiki-link.
        clearTimeout(closeTimerRef.current);
      } else if (!el && !cardRef.current?.contains(e.target as Node)) {
        clearTimeout(openTimerRef.current);
        currentElementRef.current = null;
        closeTimerRef.current = window.setTimeout(() => {
          setIsVisible(false);
          setTarget(null);
        }, CLOSE_DELAY_MS);
      }
    };

    const onMouseOut = (e: MouseEvent) => {
      const related = e.relatedTarget as HTMLElement | null;
      if (cardRef.current?.contains(related)) {
        clearTimeout(closeTimerRef.current);
        return;
      }
      if (related?.closest?.("[data-wiki-link]") === currentElementRef.current) return;
      clearTimeout(openTimerRef.current);
      currentElementRef.current = null;
      closeTimerRef.current = window.setTimeout(() => {
        setIsVisible(false);
        setTarget(null);
      }, CLOSE_DELAY_MS);
    };

    const onClickCapture = (e: MouseEvent) => {
      if (!suppressNextWikiLinkClickAfterLongPressRef.current) return;
      if (!(e.target as HTMLElement).closest("[data-wiki-link]")) return;
      e.preventDefault();
      e.stopPropagation();
      suppressNextWikiLinkClickAfterLongPressRef.current = false;
    };

    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-wiki-link]") && isVisible) closeCard();
    };

    const onTouchStart = (e: TouchEvent) => {
      const el = (e.target as HTMLElement).closest("[data-wiki-link]") as HTMLElement | null;
      if (!el) return;
      if (isWithinTypingSuppressWindow(editor, lastKeyTimeRef)) return;
      longPressTimerRef.current = window.setTimeout(() => {
        if (isWithinTypingSuppressWindow(editor, lastKeyTimeRef)) return;
        openCard(el);
        suppressNextWikiLinkClickAfterLongPressRef.current = true;
      }, LONG_PRESS_MS);
    };
    const clearLongPressTimer = () => clearTimeout(longPressTimerRef.current);
    const onTouchEnd = clearLongPressTimer;
    const onTouchMove = clearLongPressTimer;
    // touchcancel: OS ジェスチャ等で長押しタイマーを破棄 / clear long-press timer on touch cancel (e.g. OS gestures)
    const onTouchCancel = clearLongPressTimer;

    container.addEventListener("mouseover", onMouseOver);
    container.addEventListener("mouseout", onMouseOut);
    container.addEventListener("click", onClickCapture, true);
    container.addEventListener("click", onClick);
    container.addEventListener("touchstart", onTouchStart, { passive: true });
    container.addEventListener("touchend", onTouchEnd);
    container.addEventListener("touchmove", onTouchMove, { passive: true });
    container.addEventListener("touchcancel", onTouchCancel);

    return () => {
      container.removeEventListener("mouseover", onMouseOver);
      container.removeEventListener("mouseout", onMouseOut);
      container.removeEventListener("click", onClickCapture, true);
      container.removeEventListener("click", onClick);
      container.removeEventListener("touchstart", onTouchStart);
      container.removeEventListener("touchend", onTouchEnd);
      container.removeEventListener("touchmove", onTouchMove);
      container.removeEventListener("touchcancel", onTouchCancel);
      clearTimeout(openTimerRef.current);
      clearTimeout(closeTimerRef.current);
      clearTimeout(longPressTimerRef.current);
    };
  }, [editorContainerRef, editor, openCard, closeCard, isVisible]);

  // モバイル: 外部タッチで閉じる / Close on outside touch (mobile)
  useEffect(() => {
    if (!isVisible) return;
    let listener: ((e: TouchEvent) => void) | null = null;
    const timer = window.setTimeout(() => {
      listener = (e: TouchEvent) => {
        if (cardRef.current?.contains(e.target as Node)) return;
        closeCard();
      };
      document.addEventListener("touchstart", listener);
    }, 100);
    return () => {
      clearTimeout(timer);
      if (listener) document.removeEventListener("touchstart", listener);
    };
  }, [isVisible, closeCard]);

  const handleCardMouseEnter = useCallback(() => {
    clearTimeout(closeTimerRef.current);
  }, []);

  const handleCardMouseLeave = useCallback(() => {
    closeTimerRef.current = window.setTimeout(() => {
      setIsVisible(false);
      setTarget(null);
      currentElementRef.current = null;
    }, CLOSE_DELAY_MS);
  }, []);

  return {
    target,
    isVisible,
    cardRef,
    closeCard,
    handleCardMouseEnter,
    handleCardMouseLeave,
  };
}
