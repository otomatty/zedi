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
