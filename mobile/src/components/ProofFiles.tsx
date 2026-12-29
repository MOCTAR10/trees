import { FileText, Paperclip } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { attachProofFile, listProofFiles, ProofFile, ProofRecordType } from "../api/client";
import { frDate } from "../design/format";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { openProofFile } from "../pdf";
import { pickProof } from "../utils/pickProof";
import { refusedFile } from "../utils/refusedFile";

const t = fr.proofs;

interface Props {
  type: ProofRecordType;
  id: number;
  /** The company can attach the document as long as it is not verified. */
  canAttach?: boolean;
  /** Already verified: a file can only be added when there is none. */
  canAttachMissing?: boolean;
  /** Files already known (decision page): nothing is fetched. */
  files?: ProofFile[];
  onAttached?: () => void;
  /** Another document proves the record: a missing file is not reported. */
  optional?: boolean;
}

/** The uploaded document of a record: opened by the Ministry, attached by the company. */
export default function ProofFiles({ type, id, canAttach, canAttachMissing, files: known, onAttached, optional }: Props) {
  const s = useStyles();
  const theme = useTheme();
  const [files, setFiles] = useState<ProofFile[] | null>(known ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFiles((await listProofFiles(type, id)) ?? []);
    } catch {
      setError(t.loadError);
    }
  }, [type, id]);

  useEffect(() => {
    if (known) setFiles(known);
    else void load();
  }, [known, load]);

  const attach = async () => {
    setError(null);
    const file = await pickProof();
    if (!file) return;
    const why = await refusedFile(file);
    if (why) return setError(why);
    setBusy(true);
    try {
      await attachProofFile(type, id, file);
      await load();
      onAttached?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.attachError);
    } finally {
      setBusy(false);
    }
  };

  const open = async (file: ProofFile) => {
    setError(null);
    try {
      await openProofFile(file);
    } catch {
      setError(t.openError);
    }
  };

  const current = files?.find((f) => !f.superseded_at);
  return (
    <View style={s.wrap} testID={`proof-${type}-${id}`}>
      {files?.map((f) => (
        <Pressable
          key={f.id}
          onPress={() => void open(f)}
          accessibilityRole="link"
          style={s.file}
          testID={`proof-open-${f.id}`}
        >
          <FileText size={16} color={f.superseded_at ? theme.c.muted : theme.c.olive} />
          <Txt variant="small" bold={!f.superseded_at} tone={f.superseded_at ? "muted" : "olive"} numberOfLines={1} style={s.name}>
            {f.file_name}
          </Txt>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {f.superseded_at ? t.previous : frDate(f.created_at)}
          </Txt>
        </Pressable>
      ))}
      {files && !current && !optional ? (
        <Txt variant="caption" tone="warn" testID={`proof-missing-${type}-${id}`}>
          {t.none}
        </Txt>
      ) : null}
      {files && (canAttach || (canAttachMissing && !current)) ? (
        <Button
          compact
          variant="secondary"
          icon={<Paperclip size={16} color={theme.c.olive} />}
          label={current ? t.replace : t.attach}
          loading={busy}
          disabled={busy}
          onPress={() => void attach()}
          style={s.button}
          testID={`proof-attach-${type}-${id}`}
        />
      ) : null}
      {error ? (
        <Txt variant="caption" tone="risk">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  wrap: { gap: th.space.xs },
  file: { flexDirection: "row", alignItems: "center", gap: th.space.sm, minHeight: 32 },
  name: { flexShrink: 1, minWidth: 0 },
  button: { alignSelf: "flex-start" },
}));
