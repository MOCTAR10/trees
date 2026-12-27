import { CalendarRange, FileCheck2, FileText, Gavel, Handshake, Landmark, LucideIcon, ReceiptText, ScrollText, Stamp, Users } from "lucide-react-native";

import { InboxQueueKey } from "../../api/client";

export const QUEUE_ICON: Partial<Record<InboxQueueKey, LucideIcon>> = {
  documents: FileText,
  authorizations: Stamp,
  pao: CalendarRange,
  studies: ScrollText,
  certifications: FileCheck2,
  taxes: ReceiptText,
  agreements: Handshake,
  titles: Landmark,
  followups: Gavel,
  orphans: Users,
};
