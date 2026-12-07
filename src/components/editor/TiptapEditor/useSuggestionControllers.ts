import { useCallback, useRef, useState } from "react";
import type { WikiLinkSuggestionState } from "../extensions/wikiLinkSuggestionPlugin";
import type { SlashSuggestionState } from "../extensions/slashSuggestionPlugin";
import type { TagSuggestionState } from "../extensions/tagSuggestionPlugin";
import type { WikiLinkSuggestionHandle } from "../extensions/WikiLinkSuggestion";
import type { TagSuggestionHandle } from "../extensions/TagSuggestion";
import type { SlashSuggestionHandle } from "./SlashSuggestionLayer";
import {
  isSameSlashSuggestionState,
  isSameTagSuggestionState,
  isSameWikiLinkSuggestionState,
} from "./suggestionStateUtils";

export function useSuggestionControllers() {
  const [suggestionState, setSuggestionState] = useState<WikiLinkSuggestionState | null>(null);
  const [slashState, setSlashState] = useState<SlashSuggestionState | null>(null);
  const [tagSuggestionState, setTagSuggestionState] = useState<TagSuggestionState | null>(null);
  const suggestionRef = useRef<WikiLinkSuggestionHandle>(null);
  const slashRef = useRef<SlashSuggestionHandle>(null);
  const tagSuggestionRef = useRef<TagSuggestionHandle>(null);

  const handleStateChange = useCallback((state: WikiLinkSuggestionState) => {
    setSuggestionState((prev) => (isSameWikiLinkSuggestionState(prev, state) ? prev : state));
  }, []);
  const handleSlashStateChange = useCallback((state: SlashSuggestionState) => {
    setSlashState((prev) => (isSameSlashSuggestionState(prev, state) ? prev : state));
  }, []);
  const handleTagSuggestionStateChange = useCallback((state: TagSuggestionState) => {
    setTagSuggestionState((prev) => (isSameTagSuggestionState(prev, state) ? prev : state));
  }, []);

  return {
    suggestionState,
    slashState,
    tagSuggestionState,
    suggestionRef,
    slashRef,
    tagSuggestionRef,
    handleStateChange,
    handleSlashStateChange,
    handleTagSuggestionStateChange,
  };
}
