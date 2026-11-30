import type { JSX } from "hono/jsx/dom/jsx-runtime";
interface Person {
  name: string;
  color?: string;
}

function personColor(name: string): string {
  let hash = 0;
  for (const character of name) {
    hash = Math.imul(hash, 31) + (character.codePointAt(0) ?? 0);
  }
  return `var(--person-${((hash >>> 0) % 4) + 1})`;
}

/** Shows a person's initial and exposes their full name. / 頭文字を表示し、読み上げには名前全体を使う。 */
export function Avatar({
  name,
  color,
  size = 28,
  label = name,
}: Person & { size?: number; label?: string }): JSX.Element {
  return (
    <span
      class="z-avatar"
      role="img"
      aria-label={label}
      style={{ backgroundColor: color ?? personColor(name), "--z-avatar-size": `${size}px` }}
    >
      {[...name][0]}
    </span>
  );
}

/** Shows overlapping avatars with a count for additional people. / アバターを重ね、表示上限を超えた人数を示す。 */
export function AvatarStack({
  people,
  max = 3,
  label,
}: {
  people: Person[];
  max?: number;
  label?: string;
}): JSX.Element {
  const visible = people.slice(0, Math.max(0, max));
  const overflow = people.length - visible.length;
  return (
    <div
      class="z-avatar-stack"
      role="group"
      aria-label={label ?? `いまいる人: ${people.map(({ name }) => name).join("、")}`}
    >
      {visible.map((person, index) => (
        <Avatar key={`${person.name}-${index}`} {...person} />
      ))}
      {overflow > 0 && <span class="z-avatar z-avatar-overflow">+{overflow}</span>}
    </div>
  );
}
