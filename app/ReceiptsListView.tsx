"use client";

import { FormEvent, useMemo, useState } from "react";
import type { StoredReceiptSummary } from "./types";

function formatWhen(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default function ReceiptsListView({
  mode,
  receipts,
  busy,
  error,
  onRefresh,
  onOpen,
  onSearch,
}: {
  mode: "pending" | "completed";
  receipts: StoredReceiptSummary[];
  busy: boolean;
  error: string;
  onRefresh: () => void;
  onOpen: (item: StoredReceiptSummary) => void;
  onSearch: (query: string) => void;
}) {
  const [query, setQuery] = useState("");
  const title = mode === "pending" ? "Pending receiving" : "Completed";
  const body =
    mode === "pending"
      ? "Orders waiting on more goods or manager confirm. Open one to add counts, then confirm to generate the scanned form."
      : "Confirmed receipts with scanned forms generated.";

  const emptyCopy = useMemo(() => {
    if (query.trim()) {
      return mode === "pending"
        ? "No pending receipts matched that search."
        : "No completed receipts matched that search.";
    }
    return mode === "pending"
      ? "No pending receipts yet. Save a partial receive from the Receive tab and it will show up here."
      : "No confirmed receipts yet.";
  }, [mode, query]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    onSearch(query.trim());
  }

  return (
    <div className="app-shell">
      <header className="list-header">
        <div className="list-toolbar">
          <button type="button" onClick={onRefresh} disabled={busy}>
            {busy ? "Loading..." : "Refresh"}
          </button>
          <span />
        </div>
        <h1>{title}</h1>
        <p className="progress-copy">
          {receipts.length
            ? `${receipts.length} ${mode === "pending" ? "pending" : "completed"}`
            : body}
        </p>
      </header>

      <form className="list-search" onSubmit={submitSearch}>
        <label htmlFor={`${mode}-search`}>Search</label>
        <div className="list-search-row">
          <input
            id={`${mode}-search`}
            type="text"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Task, PO, client..."
          />
          <button className="ghost-btn" type="submit" disabled={busy}>
            Search
          </button>
        </div>
      </form>

      {error ? <div className="error-banner">{error}</div> : null}

      {receipts.length ? (
        <section className="item-list">
          {receipts.map((item) => {
            const waiting = Math.max(0, Number(item.totalExpected || 0) - Number(item.totalReceived || 0));
            return (
              <button
                key={item.id}
                type="button"
                className="match-row"
                disabled={busy}
                onClick={() => onOpen(item)}
              >
                <div className="item-copy">
                  <h3>{item.name}</h3>
                  <p>
                    {item.client || "Client"} · {item.productType || "Type"} · PO {item.po || "—"}
                  </p>
                  <div className="match-meta">
                    {mode === "pending" ? (
                      <span className={`form-pill ${item.isPartial ? "needs" : "ready"}`}>
                        {item.isPartial ? `Waiting ${waiting}` : "Ready to confirm"}
                      </span>
                    ) : (
                      <span className="form-pill ready">Confirmed</span>
                    )}
                    <span className="form-pill">
                      {item.totalReceived || 0}/{item.totalExpected || 0}
                    </span>
                    {item.initials ? <span className="form-pill">{item.initials}</span> : null}
                    {formatWhen(item.updatedAt || item.confirmedAt) ? (
                      <span className="form-pill">{formatWhen(item.updatedAt || item.confirmedAt)}</span>
                    ) : null}
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      ) : (
        <section className="list-card empty-state">{busy ? "Loading..." : emptyCopy}</section>
      )}
    </div>
  );
}
