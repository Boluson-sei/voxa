import {
  collection,
  DocumentData,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  startAfter,
  Timestamp,
} from "firebase/firestore";
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import firebaseConfig from "../../firebase-applet-config.json";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { AdminUserRecord } from "../types/voxa";

interface AdminUsersTabProps {
  adminEmail: string;
  onToast: (type: "info" | "warning" | "error", message: string) => void;
}

const PAGE_SIZE = 50;

function toMillis(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    val &&
    typeof val === "object" &&
    "toMillis" in val &&
    typeof (val as { toMillis: () => number }).toMillis === "function"
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

function formatDateTime(ms: number | null): string {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleString([], {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  adminEmail,
  onToast,
}) => {
  const [records, setRecords] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [lastDoc, setLastDoc] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const firestoreConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data/~2Fusers`;
  const authConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/users`;

  const loadPage = useCallback(
    async (cursor?: QueryDocumentSnapshot<DocumentData> | null) => {
      const isInitial = !cursor;
      if (isInitial) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }

      try {
        const baseRef = collection(db, "users");
        const q = cursor
          ? query(
              baseRef,
              orderBy("createdAt", "desc"),
              startAfter(cursor),
              limit(PAGE_SIZE)
            )
          : query(baseRef, orderBy("createdAt", "desc"), limit(PAGE_SIZE));

        const snap = await getDocs(q);
        const mapped: AdminUserRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: typeof data.uid === "string" ? data.uid : d.id,
            email: typeof data.email === "string" ? data.email : "",
            displayName:
              typeof data.displayName === "string" ? data.displayName : "",
            generationCount:
              typeof data.generationCount === "number"
                ? data.generationCount
                : 0,
            createdAtMs: toMillis(data.createdAt),
            updatedAtMs: toMillis(data.updatedAt),
          };
        });

        setRecords((prev) => (isInitial ? mapped : [...prev, ...mapped]));
        setLastDoc(snap.docs[snap.docs.length - 1] ?? null);
        setHasMore(snap.docs.length === PAGE_SIZE);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.LIST, "users");
        } catch {
          // Structured error logged
        }
        onToast(
          "error",
          "Could not load signed-in users. Make sure you are signed in with the admin Gmail."
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    loadPage(null);
  }, [loadPage]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.email.toLowerCase().includes(q) ||
        r.displayName.toLowerCase().includes(q)
    );
  }, [records, searchQuery]);

  const handleCopyEmail = async (uid: string, email: string) => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopiedUid(uid);
      setTimeout(() => setCopiedUid((c) => (c === uid ? null : c)), 1600);
    } catch {
      onToast("error", "Clipboard access unavailable.");
    }
  };

  const handleCopyAll = async () => {
    const emails = filtered.map((r) => r.email).filter(Boolean);
    if (emails.length === 0) return;
    try {
      await navigator.clipboard.writeText(emails.join("\n"));
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
      onToast("info", `Copied ${emails.length} Gmail address(es).`);
    } catch {
      onToast("error", "Clipboard access unavailable.");
    }
  };

  return (
    <div className="flex flex-col bg-[var(--panel)]">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--panel-2)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--signal)]/40 bg-[var(--panel)] px-2.5 py-1 font-mono text-[11px] text-[var(--signal)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Admin view
          </span>
          <span className="font-mono text-xs text-[var(--text)]">
            {records.length} signed-in user{records.length === 1 ? "" : "s"}
          </span>
          <span className="hidden sm:inline font-mono text-xs text-[var(--muted)]">
            · {adminEmail}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyAll}
            disabled={filtered.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--panel)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--signal)] disabled:opacity-40 transition-colors"
          >
            {copiedAll ? (
              <Check className="h-3.5 w-3.5 text-[var(--signal)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>Copy emails</span>
          </button>

          <button
            type="button"
            onClick={() => loadPage(null)}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--panel)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--signal)] disabled:opacity-40 transition-colors"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filter & Firebase Direct Console Shortcuts */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter signed-in users by Gmail or name…"
            aria-label="Filter signed-in users"
            className="h-9 w-full rounded-[8px] border border-[var(--border)] bg-[var(--panel-2)] pl-8 pr-3 text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--signal)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <a
            href={authConsoleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-[var(--muted)] hover:border-[var(--signal)] hover:text-[var(--text)] transition-colors"
          >
            <span>Firebase Auth</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href={firestoreConsoleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--panel-2)] px-2.5 text-[var(--muted)] hover:border-[var(--signal)] hover:text-[var(--text)] transition-colors"
          >
            <span>Firestore Users</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Directory Table */}
      {loading ? (
        <div className="p-5 space-y-2.5">
          <div className="h-10 w-full rounded-[6px] voxa-shimmer" />
          <div className="h-10 w-full rounded-[6px] voxa-shimmer" />
          <div className="h-10 w-full rounded-[6px] voxa-shimmer" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-14 px-4 text-center">
          <Mail className="h-6 w-6 text-[var(--muted)]" />
          <p className="text-sm font-medium text-[var(--text)]">
            {records.length === 0
              ? "No signed-in Gmail profiles recorded yet"
              : "No matching Gmail accounts"}
          </p>
          <p className="max-w-md text-xs text-[var(--muted)]">
            {records.length === 0
              ? "When visitors sign in with Gmail on Voxa, their verified email, display name, and generation count appear here."
              : "Try clearing your search filter."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--panel-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--muted)]">
                <th className="py-2.5 px-4 font-medium">Gmail address</th>
                <th className="py-2.5 px-4 font-medium">Name</th>
                <th className="py-2.5 px-4 font-medium text-right">Runs</th>
                <th className="py-2.5 px-4 font-medium">First signed in</th>
                <th className="py-2.5 px-4 font-medium">Last active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-xs">
              {filtered.map((item) => (
                <tr
                  key={item.uid}
                  className="hover:bg-[var(--panel-2)]/60 transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-[var(--text)]">
                    <div className="flex items-center gap-2">
                      <span className="truncate max-w-[260px]">
                        {item.email || "—"}
                      </span>
                      {item.email && (
                        <button
                          type="button"
                          onClick={() => handleCopyEmail(item.uid, item.email)}
                          aria-label={`Copy ${item.email}`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--text)]"
                        >
                          {copiedUid === item.uid ? (
                            <Check className="h-3 w-3 text-[var(--signal)]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-[var(--text)]">
                    {item.displayName || (
                      <span className="text-[var(--muted)]">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[var(--signal)]">
                    {item.generationCount}
                  </td>
                  <td className="py-3 px-4 font-mono text-[var(--muted)] whitespace-nowrap">
                    {formatDateTime(item.createdAtMs)}
                  </td>
                  <td className="py-3 px-4 font-mono text-[var(--muted)] whitespace-nowrap">
                    {formatDateTime(item.updatedAtMs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center border-t border-[var(--border)] bg-[var(--panel-2)] px-4 py-3">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => loadPage(lastDoc)}
            className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--panel)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--signal)] disabled:opacity-50"
          >
            {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{loadingMore ? "Loading…" : "Load more users"}</span>
          </button>
        </div>
      )}
    </div>
  );
};
