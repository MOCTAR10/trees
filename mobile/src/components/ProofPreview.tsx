import type { ProofFile } from "../api/client";

/** The document read inside the page: web only; the phone opens the file instead. */
export default function ProofPreview(_props: { file: Pick<ProofFile, "id" | "file_name" | "mime_type">; height: number }): React.ReactElement | null {
  return null;
}
