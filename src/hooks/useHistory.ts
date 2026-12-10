import { useCallback, useState } from "react";
import { SAMPLE_PREVIEW_MAX_HISTORY } from "../constants/voices";
import { HistoryItem } from "../types/voxa";

const HISTORY_KEY = "voxa_history_v1";

function loadInitialHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryItem[]).slice(0, SAMPLE_PREVIEW_MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

export function useHistory() {
  const [items, setItems] = useState<HistoryItem[]>(() => loadInitialHistory());

  const persist = (next: HistoryItem[]) => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // If localStorage quota is tight, trim older items and retry once
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next.slice(0, 8)));
      } catch {
        // Ignore
      }
    }
  };

  const addHistoryItem = useCallback((item: Omit<HistoryItem, "id" | "createdAt" | "textPreview">) => {
    const preview =
      item.fullText.trim().replace(/\s+/g, " ").slice(0, 140) +
      (item.fullText.trim().length > 140 ? "…" : "");

    const entry: HistoryItem = {
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      textPreview: preview,
      createdAt: new Date().toISOString(),
    };

    setItems((prev) => {
      const next = [entry, ...prev].slice(0, SAMPLE_PREVIEW_MAX_HISTORY);
      persist(next);
      return next;
    });
  }, []);

  const deleteHistoryItem = useCallback((id: string) => {
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      persist(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(() => {
    setItems([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // Ignore
    }
  }, []);

  return {
    items,
    addHistoryItem,
    deleteHistoryItem,
    clearHistory,
  };
}
