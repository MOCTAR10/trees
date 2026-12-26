import { CalendarRange, ClipboardCheck, FileCheck2, FileText, Gavel, Globe, Landmark, LucideIcon, ScrollText, Stamp, Users } from "lucide-react-native";

import { InboxQueueKey } from "../../api/client";

export const QUEUE_ICON: Partial<Record<InboxQueueKey, LucideIcon>> = {
  declarations: ClipboardCheck,
  documents: FileText,
  authorizations: Stamp,
  pao: CalendarRange,
  studies: ScrollText,
  certifications: FileCheck2,
  eudr: Globe,
  titles: Landmark,
  followups: Gavel,
  orphans: Users,
};
