import { useEffect, useState } from "react";

import { AdminInbox, getAdminInbox } from "../api/client";
import { pendingFiles } from "../screens/ministry/shared";

/** Two counters only: the files to decide and the open anomalies. The detail per type is the « À traiter » register. */
export function badgesFrom(inbox: AdminInbox): Record<string, number> {
  return {
    inbox: pendingFiles(inbox),
    anomalies: inbox.queues.find((q) => q.key === "anomalies")?.count ?? 0,
  };
}

/** Pending files shown in the Ministry side menu, read again when the page changes. */
export function useInboxBadges(enabled: boolean, page: string): Record<string, number> | undefined {
  const [badges, setBadges] = useState<Record<string, number>>();
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    getAdminInbox()
      .then((inbox) => {
        if (current) setBadges(badgesFrom(inbox));
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [enabled, page]);
  return enabled ? badges : undefined;
}
