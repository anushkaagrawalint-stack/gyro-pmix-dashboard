"use client";

import { useState, type ReactNode } from "react";

export default function AdminTabs({ tabs }: { tabs: { id: string; label: string; panel: ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]?.id);
  return (
    <>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 20, borderBottom: "1px solid var(--ln)" }}>
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setActive(t.id)} style={{ ...tab, ...(active === t.id ? tabOn : {}) }}>{t.label}</button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} style={{ display: active === t.id ? "grid" : "none", gap: 22 }}>{t.panel}</div>
      ))}
    </>
  );
}

const tab: React.CSSProperties = { fontSize: 13, fontWeight: 600, padding: "9px 16px", background: "transparent", color: "var(--mu)", border: "none", borderBottom: "2px solid transparent", marginBottom: "-1px", cursor: "pointer" };
const tabOn: React.CSSProperties = { color: "var(--ink)", borderBottomColor: "var(--ac)" };
