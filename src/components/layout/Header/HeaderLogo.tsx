import React from "react";
import { Link } from "react-router-dom";

/** h1 ではないため見出し要素にしない。リンク先は `/notes/me`（`/home` は互換用リダイレクトなので経由させない）。 */
export const HeaderLogo: React.FC = () => (
  <Link to="/notes/me">
    <span className="from-primary to-primary/70 bg-gradient-to-r bg-clip-text text-2xl font-bold tracking-tight text-transparent transition-opacity hover:opacity-80">
      Zedi
    </span>
  </Link>
);
