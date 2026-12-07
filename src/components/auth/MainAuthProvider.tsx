import { type ReactNode } from "react";
import { MockAuthProvider } from "./MockAuthProvider";

const isE2EMode = import.meta.env.VITE_E2E_TEST === "true";

export function MainAuthProvider({ children }: { children: ReactNode }) {
  if (isE2EMode) {
    return <MockAuthProvider>{children}</MockAuthProvider>;
  }
  return <>{children}</>;
}
