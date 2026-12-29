import { Plus } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import {
  CommunityAgreement,
  createEudrDiligence,
  EudrDiligence,
  FellingAacOption,
  FiledDocument,
  ForestTitle,
  listCommunityAgreements,
  listEudrDiligence,
  listFellingAacOptions,
  listMyDocuments,
  listTaxDues,
  listTaxes,
  myTitles,
  TaxDue,
  TaxReceipt,
} from "../api/client";
import { dec, frDate } from "../design/format";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, EmptyState, KeyValue, SectionTitle, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { exportDiligencePdf, sharePdf } from "../pdf";
import { Chip, FormField, FormSheet } from "../screens/ministry/FormSheet";
import { serverDetail } from "../utils/serverDetail";
import AgreementForm from "./AgreementForm";
import Badge, { taxTone, Tone } from "./Badge";
import EudrStems from "./EudrStems";
import ProofFiles from "./ProofFiles";
import ReceiptForm from "./ReceiptForm";

const t = fr.fiscal;

function agreementTone(status: string): Tone {
  if (status === "actif") return "success";
  if (status === "suspendu" || status === "soumis") return "warning";
  if (status === "rejete") return "danger";
  return "neutral";
}

const fcfa = (value: number | null | undefined): string => (value == null ? "—" : `${Math.round(value).toLocaleString("fr-FR")} FCFA`);

function useList<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setData(await fetcher());
    } catch (err) {
      console.error("finance load failed", err);
      setFailed(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, failed, load };
}

function Shell({ list, children }: { list: { data: unknown; failed: boolean; load: () => Promise<void> }; children: React.ReactNode }) {
  const s = useStyles();
  const theme = useTheme();
  if (list.failed) return <EmptyState tone="risk" message={t.error} action={{ label: fr.common.retry, onPress: () => void list.load() }} />;
  if (!list.data) return <ActivityIndicator style={s.flex} color={theme.c.olive} />;
  return <ScrollView contentContainerStyle={s.content}>{children}</ScrollView>;
}

function Head({ about, action, onPress, testID }: { about: string; action: string; onPress: () => void; testID: string }) {
  const s = useStyles();
  const theme = useTheme();
  return (
    <View style={s.head}>
      <Txt variant="small" tone="muted" style={s.about}>
        {about}
      </Txt>
      <Button testID={testID} compact label={action} icon={<Plus size={16} color={theme.c.onOlive} />} onPress={onPress} />
    </View>
  );
}

function Taxes() {
  const s = useStyles();
  const list = useList<{ dues: TaxDue[]; receipts: TaxReceipt[] }>(async () => {
    const [dues, receipts] = await Promise.all([listTaxDues(), listTaxes()]);
    return { dues: dues ?? [], receipts: receipts ?? [] };
  });
  const [form, setForm] = useState<TaxDue | "free" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const dues = list.data?.dues ?? [];
  const tied = new Set(dues.map((d) => d.receipt_id).filter((id) => id != null));
  const toPay = dues.filter((d) => d.receipt_id == null);
  const filed = dues.filter((d) => d.receipt_id != null);
  const free = (list.data?.receipts ?? []).filter((r) => !tied.has(r.id));

  return (
    <Shell list={list}>
      <Head testID="new-tax" about={t.taxesAbout} action={fr.taxes.add} onPress={() => setForm("free")} />
      {message ? (
        <Txt variant="small" tone="ok">
          {message}
        </Txt>
      ) : null}
      <SectionTitle title={t.toPayTitle} />
      {toPay.length === 0 ? (
        <Txt variant="small" tone="muted">
          {t.nothingToPay}
        </Txt>
      ) : (
        <CardGrid>
          {toPay.map((due) => (
            <Card key={due.id} testID={`due-${due.id}`}>
              <View style={s.row}>
                <Txt variant="small" bold style={s.flex}>
                  {`${fr.taxes.type[due.tax_type] ?? due.tax_type} · ${due.period_year}`}
                </Txt>
                <Badge label={fr.taxes.status[due.status] ?? due.status} tone={taxTone(due.status)} />
              </View>
              <Txt variant="heading" numeric>
                {fcfa(due.amount_fcfa)}
              </Txt>
              <Txt variant="caption" tone="muted">
                {[due.due_at ? `${t.due} ${frDate(due.due_at)}` : null, due.title_ref].filter(Boolean).join(" · ")}
              </Txt>
              {due.status === "en_retard" ? (
                <Txt variant="caption" tone="risk">
                  {t.lateRule}
                </Txt>
              ) : null}
              {due.refusal_motif ? (
                <Txt variant="caption" tone="risk">
                  {t.refused(due.refusal_motif)}
                </Txt>
              ) : null}
              <Button testID={`settle-${due.id}`} compact style={s.left} label={t.settle} onPress={() => setForm(due)} />
            </Card>
          ))}
        </CardGrid>
      )}
      <SectionTitle title={t.receiptsTitle} />
      {filed.length + free.length === 0 ? (
        <Txt variant="small" tone="muted">
          {fr.taxes.noTaxes}
        </Txt>
      ) : (
        <CardGrid>
          {[
            ...filed.map((d) => ({ id: d.receipt_id as number, type: d.tax_type, year: d.period_year, amount: d.amount_fcfa, ref: d.receipt_ref, status: d.status, paid: null, motif: d.refusal_motif })),
            ...free.map((r) => ({ id: r.id, type: r.tax_type, year: r.period_year, amount: r.amount_fcfa, ref: r.receipt_ref, status: r.status, paid: r.paid_at, motif: r.decision_motif })),
          ].map((r) => (
            <Card key={r.id} testID={`receipt-${r.id}`}>
              <View style={s.row}>
                <Txt variant="small" bold style={s.flex}>
                  {[fr.taxes.type[r.type] ?? r.type, r.year].filter(Boolean).join(" · ")}
                </Txt>
                <Badge label={r.status === "a_verifier" ? fr.docs.company.soumis : (fr.taxes.status[r.status] ?? r.status)} tone={taxTone(r.status)} />
              </View>
              <Txt variant="small">{[fcfa(r.amount), r.ref].filter(Boolean).join(" · ")}</Txt>
              {r.paid ? (
                <Txt variant="caption" tone="muted">
                  {`${t.paidOn} ${frDate(r.paid)}`}
                </Txt>
              ) : null}
              {r.motif ? (
                <Txt variant="caption" tone="risk">
                  {`${t.motif} : ${r.motif}`}
                </Txt>
              ) : null}
              <ProofFiles type="tax_receipt" id={r.id} canAttach={r.status === "a_verifier"} />
            </Card>
          ))}
        </CardGrid>
      )}
      <ReceiptForm
        visible={form != null}
        due={form === "free" ? null : form}
        onClose={() => setForm(null)}
        onDone={(attached) => {
          setForm(null);
          setMessage(attached ? fr.taxes.saved : fr.taxes.savedNoFile);
          void list.load();
        }}
      />
    </Shell>
  );
}

function Communities() {
  const s = useStyles();
  const list = useList<CommunityAgreement[]>(listCommunityAgreements);
  const titles = useList<ForestTitle[]>(myTitles);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Shell list={list}>
      <Head testID="new-agreement" about={t.agreementAbout} action={t.newAgreement} onPress={() => setCreating(true)} />
      {message ? (
        <Txt variant="small" tone="ok">
          {message}
        </Txt>
      ) : null}
      {list.data?.length ? (
        <CardGrid>
          {list.data.map((a) => (
            <Card key={a.id} testID={`agreement-${a.id}`}>
              <View style={s.row}>
                <Txt variant="small" bold style={s.flex}>
                  {a.community_name ?? t.community}
                </Txt>
                <Badge label={a.status === "soumis" ? fr.docs.company.soumis : (t.agreementStatus[a.status] ?? a.status)} tone={agreementTone(a.status)} />
              </View>
              <Txt variant="caption" tone="muted">
                {[a.title_ref, a.ccc_ref].filter(Boolean).join(" · ")}
              </Txt>
              {a.fdl_rate_fcfa_m3 != null ? <KeyValue label={t.fdlRate} value={dec(a.fdl_rate_fcfa_m3)} /> : null}
              {a.annual_volume_m3 != null ? <KeyValue label={t.annualVolume} value={dec(a.annual_volume_m3)} /> : null}
              {a.contribution_fcfa != null ? <KeyValue label={t.contribution} value={fcfa(a.contribution_fcfa)} /> : null}
              {a.decision_motif ? (
                <Txt variant="caption" tone="risk">
                  {`${t.motif} : ${a.decision_motif}`}
                </Txt>
              ) : null}
              <ProofFiles type="agreement" id={a.id} canAttach={a.status === "soumis"} />
              {a.cgsp_minutes_document_id ? (
                <>
                  <Txt variant="caption" tone="muted">
                    {t.cgspMinutes}
                  </Txt>
                  <ProofFiles type="document" id={a.cgsp_minutes_document_id} />
                </>
              ) : null}
            </Card>
          ))}
        </CardGrid>
      ) : (
        <EmptyState message={t.noAgreements} />
      )}
      <AgreementForm
        visible={creating}
        titles={titles.data ?? []}
        onClose={() => setCreating(false)}
        onDone={(attached) => {
          setCreating(false);
          setMessage(attached ? t.saved : fr.taxes.savedNoFile);
          void list.load();
        }}
      />
    </Shell>
  );
}

function Eudr() {
  const s = useStyles();
  const list = useList<EudrDiligence[]>(listEudrDiligence);
  const titles = useList<ForestTitle[]>(myTitles);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "risk" } | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);

  const exportPdf = async (id: number) => {
    setExporting(id);
    setMessage(null);
    try {
      await sharePdf(await exportDiligencePdf(id));
    } catch (err) {
      console.error("diligence export failed", err);
      setMessage({ tone: "risk", text: t.error });
    } finally {
      setExporting(null);
    }
  };

  return (
    <Shell list={list}>
      <Head testID="new-diligence" about={t.diligenceAbout} action={t.newDiligence} onPress={() => setCreating(true)} />
      {message ? (
        <Txt variant="small" tone={message.tone}>
          {message.text}
        </Txt>
      ) : null}
      {list.data?.length ? (
        <CardGrid>
          {list.data.map((d) => (
            <Card key={d.id} testID={`diligence-${d.id}`}>
              <Txt variant="small" bold>
                {d.parcel_label}
              </Txt>
              {d.title_ref ? (
                <Txt variant="caption" tone="muted">
                  {d.title_ref}
                </Txt>
              ) : null}
              <KeyValue label={t.felled} value={String(d.felled_stem_count)} />
              <KeyValue label={t.geolocated} value={String(d.geolocated_stem_count)} />
              <KeyValue label={t.insideParcel} value={String(d.inside_parcel_stem_count)} />
              <KeyValue label={t.outsideParcel} value={String(d.outside_parcel_stem_count)} />
              {d.declared_volume_m3 != null ? <KeyValue label={t.declaredVolume} value={dec(d.declared_volume_m3)} /> : null}
              <EudrStems diligenceId={d.id} />
              <Button testID={`diligence-pdf-${d.id}`} compact variant="secondary" style={s.left} label={fr.traceability.pdf} loading={exporting === d.id} onPress={() => void exportPdf(d.id)} />
            </Card>
          ))}
        </CardGrid>
      ) : (
        <EmptyState message={t.noDiligence} />
      )}
      {creating ? (
        <DiligenceForm
          titles={titles.data ?? []}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setMessage({ tone: "ok", text: t.saved });
            void list.load();
          }}
        />
      ) : null}
    </Shell>
  );
}

function DiligenceForm({ titles, onClose, onSaved }: { titles: ForestTitle[]; onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const [titleId, setTitleId] = useState<number | null>(null);
  const [parcel, setParcel] = useState("");
  const [wkt, setWkt] = useState("");
  const [aacs, setAacs] = useState<FellingAacOption[]>([]);
  const [aac, setAac] = useState<number | null>(null);
  const [volume, setVolume] = useState("");
  const [consultations, setConsultations] = useState<FiledDocument[]>([]);
  const [consultation, setConsultation] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listMyDocuments()
      .then((mine) => alive && setConsultations((mine?.documents ?? []).filter((d) => d.doc_type.includes("consultation"))))
      .catch(() => undefined);
    listFellingAacOptions()
      .then((rows) => alive && setAacs(rows ?? []))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const submit = async () => {
    if (busy) return;
    if (!parcel.trim()) return setError(t.parcelRequired);
    const m3 = parseFloat(volume.replace(",", "."));
    setBusy(true);
    setError(null);
    try {
      await createEudrDiligence({
        title_id: titleId,
        parcel_label: parcel.trim(),
        aac_id: aac,
        parcel_wkt: aac == null ? wkt.trim() || null : null,
        declared_volume_m3: Number.isFinite(m3) ? m3 : null,
        consultation_document_id: consultation,
      });
      onSaved();
    } catch (err) {
      console.error("diligence create failed", err);
      setError(serverDetail(err, t.error));
      setBusy(false);
    }
  };

  return (
    <FormSheet visible title={t.newDiligence} submitLabel={t.record} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="diligence">
      {titles.length ? (
        <>
          <Txt variant="caption" tone="muted">
            {t.title}
          </Txt>
          <View style={s.chips}>
            {titles.map((x) => (
              <Chip key={x.id} testID={`title-${x.id}`} label={x.reference ?? x.title_type} on={titleId === x.id} onPress={() => setTitleId(titleId === x.id ? null : x.id)} />
            ))}
          </View>
        </>
      ) : null}
      {aacs.length ? (
        <>
          <Txt variant="caption" tone="muted">
            {t.parcelAac}
          </Txt>
          <View style={s.chips}>
            {aacs.map((x) => (
              <Chip
                key={x.id}
                testID={`diligence-aac-${x.id}`}
                label={x.label}
                on={aac === x.id}
                onPress={() => {
                  const on = aac !== x.id;
                  setError(null);
                  setAac(on ? x.id : null);
                  if (on) setTitleId(x.title_id);
                  if (on && (!parcel.trim() || aacs.some((a) => a.label === parcel))) setParcel(x.label);
                }}
              />
            ))}
          </View>
        </>
      ) : null}
      <FormField testID="diligence-parcel" label={t.parcel} value={parcel} onChangeText={setParcel} />
      {aac == null ? <FormField testID="diligence-wkt" label={t.parcelWkt} value={wkt} onChangeText={setWkt} autoCapitalize="none" multiline /> : null}
      <FormField label={t.declaredVolume} value={volume} onChangeText={setVolume} keyboardType="numeric" />
      {consultations.length ? (
        <>
          <Txt variant="caption" tone="muted">
            {t.consultation}
          </Txt>
          <View style={s.chips}>
            {consultations.map((d) => (
              <Chip
                key={d.id}
                testID={`consultation-${d.id}`}
                label={[d.label ?? d.doc_type, d.reference].filter(Boolean).join(" · ")}
                on={consultation === d.id}
                onPress={() => setConsultation(consultation === d.id ? null : d.id)}
              />
            ))}
          </View>
        </>
      ) : null}
    </FormSheet>
  );
}

/** Finances of the company: taxes with their receipts, community agreements, EUDR follow-up. */
export default function CompanyFiscal({ view = "taxes" }: { view?: "taxes" | "ccc" | "eudr" }) {
  return view === "taxes" ? <Taxes /> : view === "ccc" ? <Communities /> : <Eudr />;
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  about: { flexGrow: 1, flexBasis: 320 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  left: { alignSelf: "flex-start" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
}));
