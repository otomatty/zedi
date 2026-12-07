/** `showTagFilterBar` が `undefined`（キー欠如）ならノート既定に従い、`true` / `false` は明示的なユーザー上書き。 */
export interface NoteFilterPreference {
  showTagFilterBar?: boolean;
}

export type NoteFilterPreferencesMap = Record<string, NoteFilterPreference>;
