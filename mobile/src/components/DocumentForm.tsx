import React, { useEffect, useState } from "react";

import { attachProofFile, ChecklistItem, DocScopeType, InventoryFile, uploadDocument } from "../api/client";
import { Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { FormField, FormSheet } from "../screens/ministry/FormSheet";
import { isoFromFr } from "../utils/dates";
import { serverDetail } from "../utils/serverDetail";
import DateField from "./DateField";
import FileField from "./FileField";

const t = fr.docs;

interface Props {
  item: ChecklistItem | null;
  /** Id of what the document concerns: the organisation, or a title, UFA or AAC (`scopeType`). */
  orgId: number;
  scopeType?: DocScopeType;
  /** Name of the title, UFA or AAC concerned. */
  place?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

/** The company files a document it received: its reference, its dates and its file. */
export default function DocumentForm({ item, orgId, scopeType = "company", place, onClose, onSaved }: Props) {
  const [reference, setReference] = useState("");
  const [authority, setAuthority] = useState("");
  const [issuedAt, setIssuedAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [file, setFile] = useState<InventoryFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const code = item?.doc_type;

  useEffect(() => {
    setReference("");
    setAuthority("");
    setIssuedAt("");
    setExpiresAt("");
    setFile(null);
    setError(null);
  }, [code, orgId]);

  const submit = async () => {
    if (!item || busy) return;
    const issued = isoFromFr(issuedAt);
    const expires = isoFromFr(expiresAt);
    if (!reference.trim()) return setError(t.referenceRequired);
    if ((issuedAt.trim() && !issued) || (expiresAt.trim() && !expires)) return setError(t.invalidDate);
    if (!file) return setError(fr.proofs.required);
    setBusy(true);
    setError(null);
    try {
      const saved = await uploadDocument({
        scope_type: scopeType,
        scope_id: orgId,
        doc_type: item.doc_type,
        reference: reference.trim(),
        authority: authority.trim() || null,
        issued_at: issued,
        expires_at: expires,
      });
      await attachProofFile("document", saved.id, file);
      onSaved();
    } catch (err) {
      console.error("document upload failed", err);
      setError(err instanceof Error && !/^Upload \d/.test(err.message) ? err.message : serverDetail(err, t.saveError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet visible={!!item} title={item?.label ?? ""} submitLabel={t.submit} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="doc">
      {place ? <Txt variant="small">{`${fr.proofs.chooseTarget} : ${place}`}</Txt> : null}
      <FormField testID="doc-reference" label={t.reference} value={reference} onChangeText={setReference} />
      <FormField label={t.authority} value={authority} onChangeText={setAuthority} />
      {item ? (
        <>
          <DateField testID="doc-issued" label={t.issuedAt} value={issuedAt} onChange={setIssuedAt} />
          <DateField testID="doc-expires" label={t.expiresAt} value={expiresAt} onChange={setExpiresAt} />
        </>
      ) : null}
      <FileField testID="doc-pick" label={t.file} file={file} onChange={setFile} disabled={busy} />
    </FormSheet>
  );
}
