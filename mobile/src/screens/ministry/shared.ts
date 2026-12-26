import { AdminInbox, InboxQueueKey } from "../../api/client";

export type DomainKey =
  | "titres"
  | "comptes"
  | "declarations"
  | "documents"
  | "certifications"
  | "anomalies"
  | "tracabilite"
  | "controles"
  | "autorites"
  | "fiscal"
  | "especes"
  | "sntbg";

/** Where a pending file of each queue is decided. */
export const QUEUE_DOMAIN: Record<InboxQueueKey, DomainKey> = {
  declarations: "declarations",
  documents: "documents",
  authorizations: "titres",
  pao: "titres",
  studies: "titres",
  certifications: "certifications",
  eudr: "fiscal",
  titles: "titres",
  anomalies: "anomalies",
  orphans: "comptes",
  followups: "controles",
};

/** Queues whose files open on the unified decision page. */
export const DECIDABLE: InboxQueueKey[] = [
  "declarations",
  "documents",
  "authorizations",
  "pao",
  "studies",
  "certifications",
  "eudr",
  "titles",
  "followups",
];

/** Files waiting for a decision: anomalies and unlinked accounts are not files. */
export function pendingFiles(inbox: AdminInbox): number {
  return inbox.queues.filter((q) => DECIDABLE.includes(q.key)).reduce((sum, q) => sum + q.count, 0);
}

/** Whole days since an ISO date (0 = today), or null. */
export function daysSince(iso: string | null | undefined, now: Date = new Date()): number | null {
  if (!iso) return null;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - when.getTime()) / 86400000));
}
