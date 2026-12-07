import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Icon } from "./Icon";
import "./Toast.css";

export function Toast({ messages }: { messages: readonly string[] }): JSX.Element | null {
  if (messages.length === 0) return null;
  return (
    <div class="z-toast" role="status">
      <Icon name="info" />
      <span>
        {messages.map((message) => (
          <span key={message} class="z-toast-line">
            {message}
          </span>
        ))}
      </span>
    </div>
  );
}
