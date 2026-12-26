import { FileText, PauseCircle, PlayCircle } from "lucide-react-native";
import React, { useState } from "react";
import { TextInput, View } from "react-native";

import { decideCertification } from "../../api/client";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportCertificationPdf, sharePdf } from "../../pdf";

const t = fr.ministry;
const c = t.certificates;

interface Props {
  id: number;
  status: string;
  onChanged: () => Promise<void>;
}

/** After the verification of a certificate: record its suspension by the certification body, lift it, or open its sheet. */
export default function CertificateActions({ id, status, onChanged }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const [asking, setAsking] = useState(false);
  const [motif, setMotif] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<"state" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: "state" | "pdf", action: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch {
      setError(kind === "state" ? t.decideError : fr.cert.error);
    } finally {
      setBusy(null);
    }
  };
  const record = (decision: "actif" | "suspendu") =>
    run("state", async () => {
      await decideCertification(id, decision, decision === "suspendu" ? motif.trim() : null);
      setAsking(false);
      setMotif("");
      await onChanged();
    });
  const suspend = () => {
    if (motif.trim()) void record("suspendu");
    else setMissing(true);
  };

  return (
    <View style={s.actions}>
      {asking ? (
        <>
          <Txt variant="small">{c.suspendHint}</Txt>
          <Txt variant="small" bold>
            {t.motifAsk}
          </Txt>
          <TextInput
            testID="certificate-motif"
            accessibilityLabel={t.motifLabel}
            style={[s.input, missing && s.inputError]}
            value={motif}
            onChangeText={(v) => {
              setMotif(v);
              setMissing(false);
            }}
            multiline
          />
          {missing ? (
            <Txt variant="caption" tone="risk">
              {t.motifRequired}
            </Txt>
          ) : null}
          <Button testID="certificate-suspend-confirm" label={c.suspendConfirm} loading={busy === "state"} disabled={busy != null} onPress={suspend} />
          <Button label={fr.admin.cancel} variant="secondary" disabled={busy != null} onPress={() => setAsking(false)} />
        </>
      ) : (
        <>
          {status === "actif" ? (
            <Button
              testID="certificate-suspend"
              label={c.suspend}
              variant="secondary"
              icon={<PauseCircle size={17} color={theme.c.olive} strokeWidth={1.8} />}
              disabled={busy != null}
              onPress={() => setAsking(true)}
            />
          ) : null}
          {status === "suspendu" ? (
            <Button
              testID="certificate-lift"
              label={c.lift}
              icon={<PlayCircle size={17} color={theme.c.onOlive} strokeWidth={1.8} />}
              loading={busy === "state"}
              disabled={busy != null}
              onPress={() => void record("actif")}
            />
          ) : null}
          <Button
            testID="certificate-pdf"
            label={c.sheet}
            variant="secondary"
            icon={<FileText size={17} color={theme.c.olive} strokeWidth={1.8} />}
            loading={busy === "pdf"}
            disabled={busy != null}
            onPress={() => void run("pdf", async () => sharePdf(await exportCertificationPdf(id)))}
          />
        </>
      )}
      {error ? (
        <Txt variant="caption" tone="risk">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  actions: { alignSelf: "stretch", gap: th.space.sm },
  input: {
    minHeight: 72,
    maxHeight: 110,
    borderRadius: th.radius.md,
    borderWidth: 1.5,
    borderColor: th.c.line,
    backgroundColor: th.c.surface2,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 15,
    paddingHorizontal: th.space.md,
    paddingVertical: th.space.sm,
    textAlignVertical: "top",
  },
  inputError: { borderColor: th.c.risk },
}));
