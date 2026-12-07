import React from "react";
import Container from "./Container";

export interface PageLoadingOrDeniedProps {
  children: React.ReactNode;
}

export function PageLoadingOrDenied({ children }: PageLoadingOrDeniedProps): React.JSX.Element {
  return (
    <div className="min-h-0 flex-1 py-10">
      <Container>{children}</Container>
    </div>
  );
}
