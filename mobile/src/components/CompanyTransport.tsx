import { Plus } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import { actOnTransportDocument, listTransportDocuments, TransportDocument } from "../api/client";
import { dec } from "../design/format";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { exportTransportPdf, sharePdf } from "../pdf";
import Badge, { Tone } from "./Badge";
import TransportForm from "./TransportForm";

const t = fr.traceability;

function tone(status: string): Tone {
  if (status === "receptionne") return "success";
  if (status === "emis") return "accent";
  return "warning";
}

/** Whose turn it is: the sender confirms the departure, the destination receives. */
const canAct = (d: TransportDocument) =>
  (d.status === "brouillon" && d.direction !== "entrant") || (d.status === "emis" && (d.direction === "entrant" || !d.destination_org_id));

/** Transport documents of the company, those waiting for it first. */
export default function CompanyTransport() {
  const s = useStyles();
  const theme = useTheme();
  const [docs, setDocs] = useState<TransportDocument[] | null>(null);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "risk" } | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      setDocs(await listTransportDocuments());
    } catch (err) {
      console.error("transport load failed", err);
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCodes = useMemo(
    () => new Set((docs ?? []).filter((d) => d.direction !== "entrant" && d.status !== "receptionne").flatMap((d) => d.tree_codes)),
    [docs],
  );

  const advance = async (doc: TransportDocument) => {
    setBusyId(doc.id);
    setMessage(null);
    try {
      await actOnTransportDocument(doc.id, doc.status === "brouillon" ? "emis" : "receptionne");
      await load();
    } catch (err) {
      console.error("transport transition failed", err);
      setMessage({ tone: "risk", text: err instanceof Error && err.message ? err.message : t.error });
    } finally {
      setBusyId(null);
    }
  };

  const exportDoc = async (id: number) => {
    setExporting(id);
    setMessage(null);
    try {
      await sharePdf(await exportTransportPdf(id));
    } catch (err) {
      console.error("transport export failed", err);
      setMessage({ tone: "risk", text: t.error });
    } finally {
      setExporting(null);
    }
  };

  if (error) return <EmptyState tone="risk" message={t.error} action={{ label: fr.common.retry, onPress: () => void load() }} />;
  if (!docs) return <ActivityIndicator style={s.flex} color={theme.c.olive} />;
  const ordered = [...docs].sort((a, b) => Number(canAct(b)) - Number(canAct(a)));

  return (
    <ScrollView contentContainerStyle={s.content} testID="company-transport">
      <View style={s.head}>
        <Txt variant="small" tone="muted" style={s.about}>
          {t.transportAbout}
        </Txt>
        <Button
          testID="new-transport"
          compact
          label={t.newDocument}
          icon={<Plus size={16} color={theme.c.onOlive} />}
          onPress={() => {
            setMessage(null);
            setCreating(true);
          }}
        />
      </View>
      {message ? (
        <Txt variant="small" tone={message.tone}>
          {message.text}
        </Txt>
      ) : null}
      {docs.length === 0 ? (
        <EmptyState message={t.noDocuments} />
      ) : (
        <CardGrid>
          {ordered.map((doc) => (
            <Card key={doc.id} testID={`transport-${doc.id}`}>
              <View style={s.row}>
                <Txt variant="small" bold style={s.flex}>
                  {doc.reference ?? t.docTypeLabel[doc.doc_type] ?? doc.doc_type}
                </Txt>
                <Badge label={t.transportStatus[doc.status] ?? doc.status} tone={tone(doc.status)} />
              </View>
              <Txt variant="small">
                {[doc.direction === "entrant" ? t.incoming : t.outgoing, `${doc.tree_codes.length} ${doc.tree_codes.length > 1 ? "grumes" : "grume"}`, `${dec(doc.volume_m3 ?? 0)} m³ (${t.volume.toLowerCase()})`].join(" · ")}
              </Txt>
              <Txt variant="caption" tone="muted">
                {doc.direction === "entrant" && doc.org_name ? t.fromOrg(doc.org_name) : doc.destination_name ? t.toOrg(doc.destination_name) : doc.to_label ? t.toOrg(doc.to_label) : t.noDestination}
              </Txt>
              {doc.from_label ? (
                <Txt variant="caption" tone="muted">
                  {`${t.from} : ${doc.from_label}`}
                </Txt>
              ) : null}
              <View style={s.actions}>
                {canAct(doc) ? (
                  <Button
                    testID={`transport-advance-${doc.id}`}
                    compact
                    label={doc.status === "brouillon" ? t.issue : t.receive}
                    loading={busyId === doc.id}
                    onPress={() => void advance(doc)}
                  />
                ) : null}
                <Button testID={`transport-pdf-${doc.id}`} compact variant="ghost" label={t.pdf} loading={exporting === doc.id} onPress={() => void exportDoc(doc.id)} />
              </View>
            </Card>
          ))}
        </CardGrid>
      )}
      {creating ? (
        <TransportForm
          busyCodes={openCodes}
          onClose={() => setCreating(false)}
          onSaved={(done) => {
            setCreating(false);
            setMessage({ tone: done === t.notDeparted ? "risk" : "ok", text: done });
            void load();
          }}
        />
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  about: { flexGrow: 1, flexBasis: 320 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
}));
