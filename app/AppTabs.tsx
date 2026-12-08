"use client";

import type { AppTab } from "./types";

const TABS: { id: AppTab; label: string }[] = [
  { id: "receive", label: "Receive" },
  { id: "pending", label: "Pending" },
  { id: "completed", label: "Done" },
  { id: "warehouse", label: "Warehouse" },
];

export default function AppTabs({
  tab,
  onChange,
  pendingCount = 0,
}: {
  tab: AppTab;
  onChange: (tab: AppTab) => void;
  pendingCount?: number;
}) {
  return (
    <nav className="app-tabs" aria-label="App sections">
      {TABS.map((entry) => (
        <button
          key={entry.id}
          type="button"
          className={`app-tab${tab === entry.id ? " is-active" : ""}`}
          onClick={() => onChange(entry.id)}
        >
          <span>{entry.label}</span>
          {entry.id === "pending" && pendingCount > 0 ? (
            <em className="tab-count" aria-label={`${pendingCount} pending`}>
              {pendingCount > 99 ? "99+" : pendingCount}
            </em>
          ) : null}
        </button>
      ))}
    </nav>
  );
}
