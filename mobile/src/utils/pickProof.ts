import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

import { InventoryFile } from "../api/client";

/** The document to upload: any PDF or image on the web, a photo of it on the phone. */
export async function pickProof(): Promise<InventoryFile | null> {
  if (Platform.OS === "web") {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "application/pdf,image/jpeg,image/png";
      input.onchange = () => {
        const file = input.files?.[0];
        resolve(file ? { name: file.name, blob: file } : null);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const { File } = await import("expo-file-system");
  return { name: asset.fileName ?? "document.jpg", blob: new File(asset.uri) as unknown as Blob };
}
