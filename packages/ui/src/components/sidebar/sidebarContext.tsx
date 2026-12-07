import * as React from "react";

import type { SidebarContextValue } from "./sidebarTypes";

export const SidebarContext = React.createContext<SidebarContextValue | null>(null);
