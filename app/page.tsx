"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import AppTabs from "./AppTabs";
import ReceiveView, { GeneratingModal, RefreshModal } from "./ReceiveView";
import ReceiptsListView from "./ReceiptsListView";
import WarehouseView from "./WarehouseView";
import { API_URL } from "./env";
import {
  composeBoxSnippet,
  composeFormNotes,
  upsertBoxSnippet,
  type AppTab,
  type MondayMatch,
  type ReceiptDetail,
  type StoredReceiptSummary,
} from "./types";

const INITIALS_KEY = "pi-receiving-initials";

function BoxIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path
        d="M21 8l-9-5-9 5v8l9 5 9-5V8z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M3.3 7.8L12 12.5l8.7-4.7M12 22V12.5" />
    </svg>
  );
}

function loadInitials() {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(INITIALS_KEY) || "";
}

export default function HomePage() {
  const [tab, setTab] = useState<AppTab>("receive");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<MondayMatch[] | null>(null);
  const [receipt, setReceipt] = useState<ReceiptDetail | null>(null);
  const [receiptMode, setReceiptMode] = useState<"receive" | "pending" | "completed">("receive");
  const [initials, setInitials] = useState(loadInitials);
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [extraNotes, setExtraNotes] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [refreshIn, setRefreshIn] = useState<number | null>(null);
  const [refreshTitle, setRefreshTitle] = useState("Saved");
  const [generatingName, setGeneratingName] = useState("");
  const [pendingReceipts, setPendingReceipts] = useState<StoredReceiptSummary[]>([]);
  const [completedReceipts, setCompletedReceipts] = useState<StoredReceiptSummary[]>([]);
  const [listError, setListError] = useState("");
  const [listLoading, setListLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const searchCopy = useMemo(() => {
    return {
      title: "Receive",
      body: "Search Monday by task or PO. Count what came in and save as pending. Confirm later to generate the scanned form.",
      submit: loading ? "Searching..." : "Search Monday",
      label: "Task name",
      placeholder: "Rising Sun",
    };
  }, [loading]);

  async function api(body: Record<string, unknown>) {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as {
      success?: boolean;
      error?: string;
      matches?: MondayMatch[];
      receipt?: ReceiptDetail;
      receipts?: StoredReceiptSummary[];
      count?: number;
      generated?: boolean;
    };
    if (!response.ok || !payload.success) {
      throw new Error(payload.error || "Could not talk to receiving API.");
    }
    return payload;
  }

  const loadReceiptList = useCallback(
    async (status: "pending" | "completed", search = "") => {
      setListLoading(true);
      setListError("");
      try {
        const payload = await api({ action: "listReceipts", status, query: search });
        const rows = (payload.receipts || []) as StoredReceiptSummary[];
        if (status === "pending") {
          setPendingReceipts(rows);
          if (!search) setPendingCount(rows.length);
        } else {
          setCompletedReceipts(rows);
        }
      } catch (err) {
        setListError(err instanceof Error ? err.message : "Could not load receipts.");
      } finally {
        setListLoading(false);
      }
    },
    []
  );

  const refreshPendingCount = useCallback(async () => {
    try {
      const payload = await api({ action: "listReceipts", status: "pending" });
      setPendingCount(Number(payload.count || payload.receipts?.length || 0));
    } catch {
      // Keep badge quiet if offline.
    }
  }, []);

  useEffect(() => {
    void refreshPendingCount();
  }, [refreshPendingCount]);

  useEffect(() => {
    if (tab === "pending") void loadReceiptList("pending");
    if (tab === "completed") void loadReceiptList("completed");
  }, [tab, loadReceiptList]);

  function applyReceipt(next: ReceiptDetail | null, mode: "receive" | "pending" | "completed" = "receive") {
    setReceipt(next);
    setReceiptMode(mode);
    setMatches(null);
    setSelectedNotes(next?.selectedNotes || []);
    setExtraNotes(next?.formNotes || "");
  }

  async function searchMonday(event: FormEvent) {
    event.preventDefault();
    if (tab !== "receive") return;
    const value = query.trim();
    if (!value) return;
    setLoading(true);
    setError("");
    setSavedNote("");
    try {
      const payload = await api({ action: "search", query: value });
      setMatches(payload.matches || []);
      setReceipt(null);
      setSelectedNotes([]);
      setExtraNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setLoading(false);
    }
  }

  async function openMatch(item: MondayMatch) {
    setLoading(true);
    setError("");
    setSavedNote("");
    try {
      if (item.canGenerateForm && item.receiptStatus !== "pending" && item.receiptStatus !== "completed") {
        setGeneratingName(item.name);
        const payload = await api({ action: "generateForm", itemId: item.id });
        applyReceipt(payload.receipt || null, payload.receipt?.status === "pending" ? "pending" : "receive");
        return;
      }
      if (!item.hasReceivingForm && item.receiptStatus !== "pending" && item.receiptStatus !== "completed") {
        throw new Error("This task does not have a receiving form yet. It needs to be in Pending Purchasing to generate one.");
      }
      const payload = await api({ action: "getReceipt", itemId: item.id });
      const next = payload.receipt || null;
      applyReceipt(
        next,
        next?.status === "completed" ? "completed" : next?.status === "pending" ? "pending" : "receive"
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load receiving form.");
    } finally {
      setGeneratingName("");
      setLoading(false);
    }
  }

  async function openStored(item: StoredReceiptSummary, mode: "pending" | "completed") {
    setLoading(true);
    setError("");
    setListError("");
    setSavedNote("");
    try {
      const payload = await api({ action: "getReceipt", itemId: item.itemId || item.id });
      applyReceipt(payload.receipt || null, mode);
      setTab(mode === "completed" ? "completed" : "pending");
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Could not open receipt.");
    } finally {
      setLoading(false);
    }
  }

  async function savePending() {
    if (!receipt) return;
    setLoading(true);
    setError("");
    try {
      window.localStorage.setItem(INITIALS_KEY, initials);
      const payload = await api({
        action: "savePending",
        itemId: receipt.id,
        initials,
        lines: receipt.lines,
        formNotes: composeFormNotes(selectedNotes, extraNotes),
        selectedNotes,
      });
      if (payload.receipt) applyReceipt(payload.receipt, "pending");
      setSavedNote(payload.receipt?.note || "Saved as pending receiving.");
      setRefreshTitle("Pending saved");
      setRefreshIn(8);
      void refreshPendingCount();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save pending receipt.");
    } finally {
      setLoading(false);
    }
  }

  async function confirmReceipt() {
    if (!receipt) return;
    setLoading(true);
    setError("");
    try {
      window.localStorage.setItem(INITIALS_KEY, initials);
      const payload = await api({
        action: "confirmReceipt",
        itemId: receipt.id,
        initials,
        lines: receipt.lines,
        formNotes: composeFormNotes(selectedNotes, extraNotes),
        selectedNotes,
      });
      if (payload.receipt) applyReceipt(payload.receipt, "completed");
      setSavedNote(payload.receipt?.note || "Confirmed. Scanned rec form saved.");
      setRefreshTitle("Confirmed");
      setRefreshIn(10);
      void refreshPendingCount();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm receipt.");
    } finally {
      setLoading(false);
    }
  }

  function resetReceive() {
    setMatches(null);
    setReceipt(null);
    setReceiptMode("receive");
    setSelectedNotes([]);
    setExtraNotes("");
    setSavedNote("");
    setRefreshIn(null);
    setGeneratingName("");
    setError("");
    setListError("");
    setQuery("");
  }

  function changeTab(next: AppTab) {
    setTab(next);
    setError("");
    setListError("");
    setSavedNote("");
    setRefreshIn(null);
    setGeneratingName("");
    if (next !== "receive") {
      setMatches(null);
      setReceipt(null);
      setReceiptMode("receive");
      setQuery("");
    }
  }

  useEffect(() => {
    if (refreshIn === null) return;
    const timer = window.setTimeout(() => {
      if (refreshIn <= 1) {
        resetReceive();
        if (tab === "pending") void loadReceiptList("pending");
        if (tab === "completed") void loadReceiptList("completed");
        return;
      }
      setRefreshIn(refreshIn - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [refreshIn, tab, loadReceiptList]);

  const tabs = <AppTabs tab={tab} onChange={changeTab} pendingCount={pendingCount} />;
  const overlays = (
    <>
      {generatingName ? <GeneratingModal name={generatingName} /> : null}
      {refreshIn !== null ? (
        <RefreshModal
          title={refreshTitle}
          note={savedNote}
          seconds={refreshIn}
          onRefreshNow={() => {
            resetReceive();
            if (tab === "pending") void loadReceiptList("pending");
            if (tab === "completed") void loadReceiptList("completed");
          }}
        />
      ) : null}
    </>
  );

  if (tab === "warehouse") {
    return (
      <main className="app">
        <WarehouseView />
        {tabs}
      </main>
    );
  }

  if ((tab === "pending" || tab === "completed") && receipt) {
    return (
      <main className="app">
        <ReceiveView
          matches={null}
          receipt={receipt}
          initials={initials}
          selectedNotes={selectedNotes}
          extraNotes={extraNotes}
          busy={loading}
          savedNote={savedNote}
          mode={receiptMode}
          onNew={resetReceive}
          onOpen={() => undefined}
          onInitials={setInitials}
          onLineChange={(id, received) => {
            setSavedNote("");
            setReceipt((current) =>
              current
                ? {
                    ...current,
                    lines: current.lines.map((line) =>
                      line.id === id ? { ...line, received } : line
                    ),
                  }
                : current
            );
          }}
          onToggleNote={(id) => {
            setSavedNote("");
            setSelectedNotes((current) =>
              current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
            );
          }}
          onExtraNotes={(value) => {
            setSavedNote("");
            setExtraNotes(value);
          }}
          onBoxCount={(id, label, counts) => {
            const total = counts.reduce((sum: number, count) => sum + Number(count || 0), 0);
            const note = composeBoxSnippet(label, counts);
            setSavedNote("");
            setReceipt((current) =>
              current
                ? {
                    ...current,
                    lines: current.lines.map((line) =>
                      line.id === id ? { ...line, received: total } : line
                    ),
                  }
                : current
            );
            setExtraNotes((current) => upsertBoxSnippet(current, label, note));
          }}
          onSavePending={() => void savePending()}
          onConfirm={() => void confirmReceipt()}
        />
        {error ? <div className="error-banner">{error}</div> : null}
        {overlays}
        {tabs}
      </main>
    );
  }

  if (tab === "pending") {
    return (
      <main className="app">
        <ReceiptsListView
          mode="pending"
          receipts={pendingReceipts}
          busy={listLoading || loading}
          error={listError}
          onRefresh={() => void loadReceiptList("pending")}
          onOpen={(item) => void openStored(item, "pending")}
          onSearch={(value) => void loadReceiptList("pending", value)}
        />
        {tabs}
      </main>
    );
  }

  if (tab === "completed") {
    return (
      <main className="app">
        <ReceiptsListView
          mode="completed"
          receipts={completedReceipts}
          busy={listLoading || loading}
          error={listError}
          onRefresh={() => void loadReceiptList("completed")}
          onOpen={(item) => void openStored(item, "completed")}
          onSearch={(value) => void loadReceiptList("completed", value)}
        />
        {tabs}
      </main>
    );
  }

  if (tab === "receive" && (matches || receipt)) {
    return (
      <main className="app">
        <ReceiveView
          matches={matches}
          receipt={receipt}
          initials={initials}
          selectedNotes={selectedNotes}
          extraNotes={extraNotes}
          busy={loading}
          savedNote={savedNote}
          mode={receiptMode}
          onNew={resetReceive}
          onOpen={(item) => void openMatch(item)}
          onInitials={setInitials}
          onLineChange={(id, received) => {
            setSavedNote("");
            setReceipt((current) =>
              current
                ? {
                    ...current,
                    lines: current.lines.map((line) =>
                      line.id === id ? { ...line, received } : line
                    ),
                  }
                : current
            );
          }}
          onToggleNote={(id) => {
            setSavedNote("");
            setSelectedNotes((current) =>
              current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]
            );
          }}
          onExtraNotes={(value) => {
            setSavedNote("");
            setExtraNotes(value);
          }}
          onBoxCount={(id, label, counts) => {
            const total = counts.reduce((sum: number, count) => sum + Number(count || 0), 0);
            const note = composeBoxSnippet(label, counts);
            setSavedNote("");
            setReceipt((current) =>
              current
                ? {
                    ...current,
                    lines: current.lines.map((line) =>
                      line.id === id ? { ...line, received: total } : line
                    ),
                  }
                : current
            );
            setExtraNotes((current) => upsertBoxSnippet(current, label, note));
          }}
          onSavePending={() => void savePending()}
          onConfirm={() => void confirmReceipt()}
        />
        {error ? <div className="error-banner">{error}</div> : null}
        {overlays}
        {tabs}
      </main>
    );
  }

  return (
    <main className="app search-mode">
      <div className="app-shell">
        <section className="search-card">
          <div className="brand-mark">
            <BoxIcon />
          </div>
          <p className="brand-kicker">Premier Ikon</p>
          <h1>{searchCopy.title}</h1>
          <p>{searchCopy.body}</p>
          <form className="search-form" onSubmit={searchMonday}>
            <label htmlFor="reference">{searchCopy.label}</label>
            <input
              id="reference"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchCopy.placeholder}
            />
            <button className="primary-btn" type="submit" disabled={loading}>
              {searchCopy.submit}
            </button>
          </form>
          {error ? <div className="error-banner">{error}</div> : null}
        </section>
      </div>
      {overlays}
      {tabs}
    </main>
  );
}
