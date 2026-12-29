import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  ConventionStatus,
  decideConvention,
  listConventions,
  TitleConvention,
} from "../api/client";
import { fr } from "../i18n/fr";
import { exportConventionPdf, sharePdf } from "../pdf";
import { useDialog } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import Badge, { conventionTone } from "./Badge";
import DocumentForm from "./DocumentForm";
import ProofFiles from "./ProofFiles";
import { frDate, shown } from "../design/format";

type Act = "provisoire" | "definitive" | "attestation";

/** Document type of each act: CFAD (Loi 016/01 art. 108 à 110), community forest (arrêté 0004/2020). */
const DOC_TYPES: Record<string, Partial<Record<Act, string>>> = {
  CFAD: { provisoire: "cpaet", definitive: "convention_definitive", attestation: "attestation_conformite" },
  FC: { provisoire: "convention_provisoire_gestion_fc", definitive: "convention_gestion_fc" },
};

/** Conventions of a title, each with the document it rests on.
 *
 * Company: uploads the convention or the attestation it received. The act is
 * recorded, and the title moves, when the Ministry verifies that document.
 * Ministry: reads the acts, opens the documents and closes a convention.
 */
export default function TitleConventions({
  titleId,
  titleType,
  mode,
}: {
  titleId: number;
  titleType?: string;
  mode: "company" | "admin";
}) {
  const th = useTheme();
  const styles = useStyles();
  const [conventions, setConventions] = useState<TitleConvention[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [uploading, setUploading] = useState<Act | null>(null);
  const codes = DOC_TYPES[titleType ?? ""] ?? {};
  const acts = (["provisoire", "definitive", "attestation"] as Act[]).filter((act) => codes[act]);
  const [terminating, setTerminating] = useState<TitleConvention | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listConventions(titleId);
      setConventions(rows ?? []);
    } catch (err) {
      console.error("conventions load failed", err);
    } finally {
      setLoading(false);
    }
  }, [titleId]);

  useEffect(() => {
    void load();
  }, [load]);

  const terminate = async (conv: TitleConvention, status: ConventionStatus, motif: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await decideConvention(titleId, conv.id, status, motif);
      setMessage(fr.titles.convention.terminated);
      await load();
    } catch (err) {
      console.error("convention decision failed", err);
      setMessage(fr.titles.convention.error);
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = async (id: number) => {
    if (exporting) return;
    setExporting(true);
    setMessage(null);
    try {
      await sharePdf(await exportConventionPdf(titleId, id));
    } catch (err) {
      console.error("convention export failed", err);
      setMessage(fr.titles.convention.error);
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.section}>
      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>{fr.titles.convention.section}</Text>
        {mode === "company" && acts.length ? (
          <View style={styles.links}>
            {acts.map((act) => (
              <TouchableOpacity
                key={act}
                onPress={() => {
                  setMessage(null);
                  setUploading(act);
                }}
                testID={`conv-upload-${act}`}
              >
                <Text style={styles.link}>+ {fr.titles.convention.upload[act]}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>

      {message ? <Text style={styles.success}>{message}</Text> : null}

      {loading ? (
        <ActivityIndicator color={th.c.olive} />
      ) : conventions.length === 0 ? (
        <Text style={styles.dim}>{fr.titles.convention.none}</Text>
      ) : (
        conventions.map((conv) => (
          <View key={conv.id} style={styles.card} testID={`conv-${conv.id}`}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>
                {fr.titles.convention.type[conv.convention_type] ?? conv.convention_type}
              </Text>
              <Badge
                label={fr.titles.convention.status[conv.status] ?? conv.status}
                tone={conventionTone(conv.status)}
              />
            </View>
            <Text style={styles.meta}>
              {`${fr.titles.convention.reference} : ${conv.reference}`}
            </Text>
            {conv.signed_at ? (
              <Text style={styles.meta}>
                {`${shown(fr.titles.convention.signedAt)} : ${frDate(conv.signed_at)}`}
              </Text>
            ) : null}
            {conv.start_date || conv.end_date ? (
              <Text style={styles.meta}>
                {`${fr.titles.convention.period} : ${conv.start_date ? frDate(conv.start_date) : "—"} → ${conv.end_date ? frDate(conv.end_date) : "—"}`}
              </Text>
            ) : null}
            {conv.surface_ha != null ? (
              <Text style={styles.meta}>
                {`${fr.titles.convention.surface} : ${conv.surface_ha.toLocaleString("fr-FR")} ${fr.titles.ha}`}
              </Text>
            ) : null}
            {conv.document_id ? <ProofFiles type="document" id={conv.document_id} /> : null}
            {conv.attestation_ref ? (
              <Text style={styles.meta}>
                {`${fr.titles.convention.attestation} : ${conv.attestation_ref}`}
                {conv.attestation_issued_at ? ` (${frDate(conv.attestation_issued_at)})` : ""}
              </Text>
            ) : null}
            {conv.attestation_document_id ? <ProofFiles type="document" id={conv.attestation_document_id} /> : null}
            {conv.decision_motif ? <Text style={styles.meta}>{conv.decision_motif}</Text> : null}

            <View style={styles.actionsRow}>
              {mode === "admin" && conv.status === "active" ? (
                <TouchableOpacity
                  style={[styles.smallBtn, styles.close]}
                  disabled={busy}
                  onPress={() => {
                    setMessage(null);
                    setTerminating(conv);
                  }}
                  testID={`conv-terminate-${conv.id}`}
                >
                  <Text style={[styles.smallBtnText, styles.closeText]}>{fr.titles.convention.terminate}</Text>
                </TouchableOpacity>
              ) : null}
              {conv.document_id ? null : (
                <TouchableOpacity
                  style={styles.smallBtn}
                  disabled={exporting}
                  onPress={() => void exportPdf(conv.id)}
                  testID={`conv-pdf-${conv.id}`}
                >
                  <Text style={styles.smallBtnText}>{fr.titles.convention.pdf}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))
      )}

      <DocumentForm
        item={
          uploading && codes[uploading]
            ? { doc_type: codes[uploading], label: fr.titles.convention.upload[uploading], status: "manquant" }
            : null
        }
        orgId={titleId}
        scopeType="title"
        onClose={() => setUploading(null)}
        onSaved={() => {
          setUploading(null);
          setMessage(fr.titles.convention.uploaded);
          void load();
        }}
      />

      <TerminateModal
        target={terminating}
        onClose={() => setTerminating(null)}
        onConfirm={(conv, status, motif) => {
          setTerminating(null);
          void terminate(conv, status, motif);
        }}
      />
    </View>
  );
}

function TerminateModal({
  target,
  onClose,
  onConfirm,
}: {
  target: TitleConvention | null;
  onClose: () => void;
  onConfirm: (conv: TitleConvention, status: ConventionStatus, motif: string) => void;
}) {
  const dialog = useDialog();
  const th = useTheme();
  const styles = useStyles();
  const [status, setStatus] = useState<ConventionStatus>("resiliee");
  const [motif, setMotif] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatus("resiliee");
    setMotif("");
    setError(null);
  }, [target]);

  const confirm = () => {
    if (target == null) return;
    if (!motif.trim()) {
      setError(fr.titles.convention.motifRequired);
      return;
    }
    onConfirm(target, status, motif.trim());
  };

  return (
    <Modal visible={target != null} transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[styles.backdrop, dialog.backdrop]}>
        <View style={[styles.modal, dialog.sheet]}>
          <Text style={styles.modalTitle}>{fr.titles.convention.terminate}</Text>
          <View style={styles.chips}>
            {(["resiliee", "expiree"] as ConventionStatus[]).map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.chip, status === s && styles.chipOn]}
                onPress={() => setStatus(s)}
                testID={`conv-terminate-status-${s}`}
              >
                <Text style={[styles.chipText, status === s && styles.chipTextOn]}>
                  {fr.titles.convention.status[s]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={styles.input}
            placeholder={fr.titles.convention.motif}
            placeholderTextColor={th.c.muted}
            value={motif}
            onChangeText={setMotif}
            testID="conv-terminate-motif"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>{fr.admin.cancel}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.submitBtn}
              onPress={confirm}
              testID="conv-terminate-submit"
            >
              <Text style={styles.submitText}>{fr.titles.convention.terminate}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  section: { gap: th.space.sm, marginTop: th.space.sm },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: th.space.sm,
  },
  sectionTitle: { color: th.c.olive, fontSize: 15, fontFamily: th.fonts.bodyBold },
  links: { flexDirection: "row", flexWrap: "wrap", maxWidth: "100%", columnGap: th.space.lg, rowGap: th.space.xs },
  link: { color: th.c.olive, fontSize: 12, fontFamily: th.fonts.bodyBold },
  success: { color: th.c.ok, fontSize: 12, fontFamily: th.fonts.bodyBold },
  dim: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body },
  card: {
    backgroundColor: th.c.surface2,
    borderRadius: 8,
    padding: th.space.sm,
    gap: th.space.xs,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: th.space.sm,
  },
  cardTitle: { color: th.c.ink, fontSize: 15, fontFamily: th.fonts.bodyBold, flexShrink: 1 },
  meta: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: th.space.sm,
    marginTop: th.space.xs,
  },
  smallBtn: {
    borderRadius: 8,
    paddingVertical: th.space.xs,
    paddingHorizontal: th.space.lg,
    backgroundColor: th.c.surface,
    borderWidth: 1,
    borderColor: th.c.line,
  },
  close: { borderColor: th.c.risk },
  closeText: { color: th.c.risk },
  smallBtnText: { color: th.c.ink, fontSize: 12, fontFamily: th.fonts.bodyBold },
  backdrop: { flex: 1, backgroundColor: "rgba(14,21,18,0.8)", justifyContent: "flex-end" },
  modal: {
    backgroundColor: th.c.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: th.space.xl,
    maxHeight: "85%",
  },
  modalTitle: {
    color: th.c.ink,
    fontSize: 19,
    fontFamily: th.fonts.bodyBold,
    marginBottom: th.space.sm,
  },
  chips: { flexDirection: "row", gap: th.space.sm, marginBottom: th.space.sm },
  chip: {
    borderRadius: 8,
    paddingVertical: th.space.xs,
    paddingHorizontal: th.space.lg,
    backgroundColor: th.c.surface2,
  },
  chipOn: { backgroundColor: th.c.olive },
  chipText: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.bodyBold },
  chipTextOn: { color: th.c.onOlive },
  input: {
    backgroundColor: th.c.surface2,
    borderRadius: 8,
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.sm,
    color: th.c.ink,
    fontSize: 15,
    fontFamily: th.fonts.body,
    marginBottom: th.space.sm,
  },
  error: { color: th.c.risk, fontSize: 12, fontFamily: th.fonts.body },
  actions: { flexDirection: "row", gap: th.space.sm, marginTop: th.space.sm },
  cancelBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: th.space.lg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: th.c.line,
  },
  cancelText: { color: th.c.ink, fontSize: 15, fontFamily: th.fonts.bodyBold },
  submitBtn: {
    flex: 2,
    alignItems: "center",
    paddingVertical: th.space.lg,
    borderRadius: 10,
    backgroundColor: th.c.olive,
  },
  submitText: { color: th.c.onOlive, fontSize: 15, fontFamily: th.fonts.bodyBold },
}));
