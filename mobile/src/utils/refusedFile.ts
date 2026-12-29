import { Platform } from "react-native";

import { InventoryFile } from "../api/client";
import { fr } from "../i18n/fr";

const MAX_BYTES = 10 * 1024 * 1024;

/** Why the server would refuse this file, told before anything is recorded (browser only). */
export async function refusedFile(file: InventoryFile): Promise<string | null> {
  if (Platform.OS !== "web") return null;
  if (!file.blob.size) return fr.proofs.refused.empty;
  if (file.blob.size > MAX_BYTES) return fr.proofs.refused.heavy;
  const head = new Uint8Array(await file.blob.slice(0, 5).arrayBuffer());
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  return starts(0x25, 0x50, 0x44, 0x46, 0x2d) || starts(0xff, 0xd8, 0xff) || starts(0x89, 0x50, 0x4e, 0x47) ? null : fr.proofs.refused.format;
}
