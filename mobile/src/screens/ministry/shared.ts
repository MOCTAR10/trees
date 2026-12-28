import { AdminInbox, DueStatus, InboxItem, InboxQueueKey, RegistryStatus } from "../../api/client";
import type { AnomalyFilters } from "./AnomaliesScreen";
import type { DocumentFilters } from "./DocumentsScreen";

export type DomainKey =
  | "titres"
  | "comptes"
  | "documents"
  | "anomalies"
  | "tracabilite"
  | "autorites"
  | "fiscal"
  | "especes"
  | "sntbg";

/** Filter a domain opens with: exactly what the pressed figure counts. */
export interface DomainFilter {
  documents?: DocumentFilters;
  anomalies?: Partial<AnomalyFilters>;
  dues?: DueStatus;
  stage?: RegistryStatus;
}

/** Where a pending file of each queue is decided. */
export const QUEUE_DOMAIN: Record<InboxQueueKey, DomainKey> = {
  documents: "documents",
  authorizations: "titres",
  pao: "titres",
  studies: "titres",
  certifications: "fiscal",
  taxes: "fiscal",
  agreements: "fiscal",
  titles: "titres",
  anomalies: "anomalies",
  orphans: "comptes",
};

/** Queues whose files open on the unified decision page. */
export const DECIDABLE: InboxQueueKey[] = [
  "documents",
  "authorizations",
  "pao",
  "studies",
  "certifications",
  "taxes",
  "agreements",
  "titles",
];

/** Files waiting for a decision: anomalies and unlinked accounts are not files. */
export function pendingFiles(inbox: AdminInbox): number {
  return inbox.queues.filter((q) => DECIDABLE.includes(q.key)).reduce((sum, q) => sum + q.count, 0);
}

/** What the law says of the answer: near or past its deadline, set by a text, or free. */
export type Due = "soon" | "legal" | "free";
export const dueOf = (item: Pick<InboxItem, "answer_due" | "answer_soon">): Due => (item.answer_soon ? "soon" : item.answer_due ? "legal" : "free");

/** Order of the work: answers owed by law first, the nearest one on top, then the oldest files. */
export function workOrder(item: Pick<InboxItem, "answer_due" | "created_at">): number {
  const after = 1e14;
  if (item.answer_due) return Date.parse(item.answer_due);
  return item.created_at ? after + Date.parse(item.created_at) : 2 * after;
}

/** Whole days since an ISO date (0 = today), or null. */
export function daysSince(iso: string | null | undefined, now: Date = new Date()): number | null {
  if (!iso) return null;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - when.getTime()) / 86400000));
}
