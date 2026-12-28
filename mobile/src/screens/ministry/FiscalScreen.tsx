import { Check, FileDown, Globe, Handshake, Plus, ReceiptText } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import {
  AgreementStatus,
  CommunityAgreement,
  createTaxDue,
  decideCommunityAgreement,
  DueStatus,
  EudrDiligence,
  ForestTitle,
  listCommunityAgreements,
  listEudrDiligence,
  listTaxDues,
  listTaxes,
  listTitles,
  TaxDue,
  TaxType,
  verifyTaxReceipt,
} from "../../api/client";
import EudrStems from "../../components/EudrStems";
import ProofFiles from "../../components/ProofFiles";
import { frDate } from "../../design/format";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, KeyValue, SlimTabs, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportDiligencePdf, sharePdf } from "../../pdf";
import { haptic } from "../../utils/haptics";
import { serverDetail } from "../../utils/serverDetail";
import { useDesktopTopTabs } from "../../web/DesktopFrame";
import { Chip, FormField, FormSheet } from "./FormSheet";
import CertificationsScreen, { CertificationFilters } from "./CertificationsScreen";
import RecordSheet from "./RecordSheet";
import { activeFilters } from "./FilterPanel";
import RegisterPage, { NameCell, StateDot, TextCell } from "./RegisterPage";

const u = fr.fiscal;
export type FiscalTab = "dues" | "certs" | "ccc" | "eudr";
const TABS: { key: FiscalTab; label: string }[] = [
  { key: "dues", label: u.tabs.dues },
  { key: "certs", label: u.tabs.certs },
  { key: "ccc", label: u.tabs.ccc },
  { key: "eudr", label: u.tabs.eudr },
];
const TAX_TYPES: TaxType[] = ["superficie", "abattage", "surveillance", "transformation", "renouvellement", "transfert", "fermage"];
const DUE_STATUSES: DueStatus[] = ["a_verifier", "en_retard", "du", "paye"];
const AGREEMENT_STATUSES: AgreementStatus[] = ["soumis", "actif", "suspendu", "clos", "rejete"];
/** What the follow-up shows of a parcel: a fact, never a decision of the Ministry. */
type Finding = "outside" | "missing" | "located" | "empty";
const FINDINGS: Finding[] = ["outside", "missing", "located", "empty"];
const findingOf = (d: EudrDiligence): Finding =>
  !d.felled_stem_count ? "empty" : d.outside_parcel_stem_count ? "outside" : d.geolocated_stem_count < d.felled_stem_count ? "missing" : "located";

const typeOf = (key: string): string => fr.taxes.type[key] ?? key;
const fcfa = (value: number | null | undefined): string => (value == null ? "—" : `${Math.round(value).toLocaleString("fr-FR")} FCFA`);

/** Rows of one list, with their loading state. */
function useRows<T>(fetchRows: () => Promise<T[]>) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setRows((await fetchRows()) ?? []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [fetchRows]);
  useEffect(() => {
    void load();
  }, [load]);
  return { all: rows ?? [], ready: rows != null, loading, error, onReload: () => void load() };
}

/** The dues, then the receipts sent for a tax no due was noted for (negative id). */
async function allDues(): Promise<TaxDue[]> {
  const [dues, receipts] = await Promise.all([listTaxDues(), listTaxes()]);
  const alone = (receipts ?? []).flatMap((r): TaxDue[] =>
    r.due_id == null && (r.status === "a_verifier" || r.status === "paye")
      ? [
          {
            id: -r.id,
            org_id: r.org_id,
            org_name: r.org_name ?? null,
            title_id: r.title_id,
            title_ref: r.title_ref ?? null,
            tax_type: r.tax_type,
            period_year: r.period_year ?? 0,
            amount_fcfa: r.amount_fcfa ?? 0,
            due_at: null,
            notes: null,
            receipt_id: r.id,
            receipt_ref: r.receipt_ref,
            receipt_amount_fcfa: r.amount_fcfa,
            paid_at: r.paid_at,
            status: r.status,
            created_at: r.created_at,
          },
        ]
      : [],
  );
  return [...(dues ?? []), ...alone];
}

function Dues({ initialStatus = null }: { initialStatus?: DueStatus | null }) {
  const theme = useTheme();
  const { all, ...state } = useRows<TaxDue>(allDues);
  const [status, setStatus] = useState<DueStatus | null>(initialStatus);
  const [type, setType] = useState<TaxType | null>(null);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState<TaxDue | null>(null);
  const q = query.trim().toLowerCase();
  const found = q ? all.filter((d) => [d.org_name, d.title_ref, d.receipt_ref, typeOf(d.tax_type)].some((v) => v?.toLowerCase().includes(q))) : all;
  const rows = (s: DueStatus | null, k: TaxType | null) => found.filter((d) => (!s || d.status === s) && (!k || d.tax_type === k));
  const pick = (s: DueStatus | null, k: TaxType | null) => {
    haptic("select");
    setStatus(s);
    setType(k);
  };
  const late = all.filter((d) => d.status === "en_retard").reduce((sum, d) => sum + d.amount_fcfa, 0);
  const onBand: Record<DueStatus, string> = { a_verifier: theme.c.goldBright, en_retard: theme.c.riskOnForest, du: theme.c.onForestMuted, paye: theme.c.okOnForest };
  const onPage: Record<DueStatus, string> = { a_verifier: theme.c.gold, en_retard: theme.c.risk, du: theme.c.muted, paye: theme.c.ok };
  const name = (d: TaxDue) => <NameCell Icon={ReceiptText} tone={d.status === "en_retard" ? "risk" : "forest"} title={`${typeOf(d.tax_type)} · ${d.period_year}`} detail={d.title_ref} />;
  const dot = (d: TaxDue) => <StateDot color={onPage[d.status]} label={fr.taxes.status[d.status] ?? d.status} />;
  return (
    <RegisterPage
      testID="dues"
      {...state}
      total={String(all.length)}
      heading={u.duesCount(state.ready ? all.length : 2)}
      note={late ? u.lateAmount(fcfa(late)) : undefined}
      cells={{
        title: fr.ministry.cols.state,
        selected: status,
        onSelect: (key) => pick(status === key ? null : key, type),
        items: DUE_STATUSES.map((key) => ({ key, testID: `due-status-${key}`, label: u.dueStatuses[key], count: rows(key, type).length, color: onBand[key] })),
      }}
      sides={[
        {
          title: u.taxType,
          options: [
            { key: "all", testID: "due-type-all", label: u.allTaxes, count: rows(status, null).length, on: !type, onPress: () => pick(status, null) },
            ...TAX_TYPES.filter((k) => all.some((d) => d.tax_type === k)).map((key) => ({
              key,
              testID: `due-type-${key}`,
              label: typeOf(key),
              count: rows(status, key).length,
              on: type === key,
              onPress: () => pick(status, type === key ? null : key),
            })),
          ],
        },
      ]}
      title={q || status || type ? fr.ministry.panel.results(rows(status, type).length) : u.allDues}
      active={activeFilters(
        ["status", status && u.dueStatuses[status], () => pick(null, type)],
        ["type", type && typeOf(type), () => pick(status, null)],
      )}
      onClear={
        q || status || type
          ? () => {
              setStatus(null);
              setType(null);
              setQuery("");
            }
          : undefined
      }
      search={{ value: query, onChange: setQuery, placeholder: u.searchDue }}
      action={
        <Button testID="new-due" label={u.newDue} compact onPress={() => setCreating(true)} icon={<Plus size={16} color={theme.c.onOlive} />} style={{ minHeight: 44 }} />
      }
      rows={rows(status, type)}
      rowKey={(d) => String(d.id)}
      rowTestID={(d) => `due-${d.id}`}
      onOpen={setOpened}
      columns={[
        { key: "tax", title: u.taxType, flex: 2, sortValue: (d) => `${typeOf(d.tax_type)} ${d.period_year}`, render: name },
        { key: "org", title: fr.ministry.cols.org, flex: 1.6, sortValue: (d) => d.org_name, render: (d) => <TextCell text={d.org_name} /> },
        {
          key: "amount",
          title: u.amount,
          width: 210,
          align: "right",
          sortValue: (d) => d.amount_fcfa,
          render: (d) => <TextCell right numeric text={fcfa(d.amount_fcfa)} />,
        },
        { key: "due", title: u.deadline, width: 112, sortValue: (d) => d.due_at, render: (d) => <TextCell numeric text={d.due_at ? frDate(d.due_at) : null} /> },
        { key: "state", title: fr.ministry.cols.state, width: 116, sortValue: (d) => DUE_STATUSES.indexOf(d.status), render: dot },
      ]}
      phoneRow={(d) => (
        <>
          {name(d)}
          <Txt variant="caption" tone="muted">
            {[d.org_name, fcfa(d.amount_fcfa), d.due_at && `${u.due} ${frDate(d.due_at)}`].filter(Boolean).join(" · ")}
          </Txt>
          {dot(d)}
        </>
      )}
      empty={all.length ? u.noMatch : u.noDues}
    >
      {creating ? (
        <NewDue
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            state.onReload();
          }}
        />
      ) : null}
      {opened ? (
        <DueSheet
          due={opened}
          onClose={() => setOpened(null)}
          onSaved={() => {
            setOpened(null);
            state.onReload();
          }}
        />
      ) : null}
    </RegisterPage>
  );
}

function DueSheet({ due: d, onClose, onSaved }: { due: TaxDue; onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const theme = useTheme();
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState<"paye" | "non_conforme" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toVerify = d.status === "a_verifier" && d.receipt_id != null;

  const conclude = async (status: "paye" | "non_conforme") => {
    if (d.receipt_id == null) return;
    if (status === "non_conforme" && !motif.trim()) return setError(u.motifRequired);
    setBusy(status);
    setError(null);
    try {
      await verifyTaxReceipt(d.receipt_id, { status, motif: motif.trim() || null });
      onSaved();
    } catch (err) {
      setError(serverDetail(err, u.error));
      setBusy(null);
    }
  };

  return (
    <RecordSheet
      Icon={ReceiptText}
      title={`${typeOf(d.tax_type)} · ${d.period_year}`}
      subtitle={fr.taxes.status[d.status] ?? d.status}
      onClose={onClose}
      testID="due-sheet"
      footer={
        toVerify ? (
          <>
            <Button testID="receipt-refuse" variant="secondary" label={u.notConform} compact loading={busy === "non_conforme"} disabled={busy != null} onPress={() => void conclude("non_conforme")} />
            <Button testID="receipt-accept" label={u.conform} compact loading={busy === "paye"} disabled={busy != null} onPress={() => void conclude("paye")} icon={<Check size={16} color={theme.c.onOlive} />} />
          </>
        ) : undefined
      }
    >
      <View>
        <KeyValue label={fr.ministry.cols.org} value={d.org_name ?? "—"} />
        <KeyValue label={u.title} value={d.title_ref ?? "—"} />
        <KeyValue label={u.claimed} value={d.id < 0 ? u.noClaim : fcfa(d.amount_fcfa)} />
        <KeyValue label={u.deadline} value={d.due_at ? frDate(d.due_at) : "—"} />
      </View>
      {d.status === "en_retard" ? <Txt variant="small">{u.lateRule}</Txt> : null}
      {d.refusal_motif ? <Txt variant="small">{u.refused(d.refusal_motif)}</Txt> : null}
      {d.receipt_id != null ? (
        <View style={s.block}>
          <Txt variant="heading">{u.receipt}</Txt>
          <View>
            <KeyValue label={fr.taxes.receiptRef} value={d.receipt_ref ?? "—"} />
            <KeyValue label={fr.taxes.receiptAmount} value={fcfa(d.receipt_amount_fcfa)} />
            {d.paid_at ? <KeyValue label={u.paidOn} value={frDate(d.paid_at)} /> : null}
          </View>
          <ProofFiles type="tax_receipt" id={d.receipt_id} />
          {toVerify ? <FormField testID="receipt-motif" label={u.motifIfRefused} value={motif} onChangeText={setMotif} /> : null}
        </View>
      ) : null}
      {d.notes ? <Txt>{d.notes}</Txt> : null}
      {error ? <Txt tone="risk">{error}</Txt> : null}
    </RecordSheet>
  );
}

function NewDue({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const [titles, setTitles] = useState<ForestTitle[]>([]);
  const [titleId, setTitleId] = useState<number | null>(null);
  const [taxType, setTaxType] = useState<TaxType>("superficie");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [amount, setAmount] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listTitles().then(setTitles, () => setError(u.error));
  }, []);

  const submit = async () => {
    const value = parseFloat(amount.replace(/\s/g, "").replace(",", "."));
    if (titleId == null) return setError(u.titleRequired);
    if (!Number.isFinite(value) || value <= 0) return setError(u.amountRequired);
    setBusy(true);
    setError(null);
    try {
      await createTaxDue({
        title_id: titleId,
        tax_type: taxType,
        period_year: parseInt(year, 10) || new Date().getFullYear(),
        amount_fcfa: value,
        due_at: dueAt.trim() || null,
        notes: notes.trim() || null,
      });
      onSaved();
    } catch {
      setError(u.error);
      setBusy(false);
    }
  };

  return (
    <FormSheet visible title={u.newDue} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="due" submitLabel={u.register}>
      <Txt variant="small">{u.dueAbout}</Txt>
      <Txt variant="caption" tone="muted">
        {u.title}
      </Txt>
      <View style={s.chips}>
        {titles.map((x) => (
          <Chip key={x.id} testID={`title-${x.id}`} label={x.reference ?? `${u.title} n° ${x.id}`} on={titleId === x.id} onPress={() => setTitleId(x.id)} />
        ))}
      </View>
      <Txt variant="caption" tone="muted">
        {u.taxType}
      </Txt>
      <View style={s.chips}>
        {TAX_TYPES.map((k) => (
          <Chip key={k} testID={`tax-${k}`} label={typeOf(k)} on={taxType === k} onPress={() => setTaxType(k)} />
        ))}
      </View>
      <FormField label={fr.taxes.period} value={year} onChangeText={setYear} keyboardType="numeric" />
      <FormField testID="due-amount" label={fr.taxes.amount} value={amount} onChangeText={setAmount} keyboardType="numeric" />
      <FormField label={u.dueAt} value={dueAt} onChangeText={setDueAt} autoCapitalize="none" />
      <FormField label={fr.traceability.notes} value={notes} onChangeText={setNotes} />
    </FormSheet>
  );
}

const allAgreements = () => listCommunityAgreements();

function Agreements() {
  const theme = useTheme();
  const { all, ...state } = useRows<CommunityAgreement>(allAgreements);
  const [status, setStatus] = useState<AgreementStatus | null>(null);
  const [opened, setOpened] = useState<CommunityAgreement | null>(null);
  const of = (s: AgreementStatus | null) => all.filter((a) => !s || a.status === s);
  const total = of("actif").reduce((sum, a) => sum + (a.contribution_fcfa ?? 0), 0);
  const color: Record<AgreementStatus, string> = { soumis: theme.c.gold, actif: theme.c.ok, suspendu: theme.c.warn, clos: theme.c.muted, rejete: theme.c.risk };
  const onBand: Record<AgreementStatus, string> = { soumis: theme.c.goldBright, actif: theme.c.okOnForest, suspendu: theme.c.goldBright, clos: theme.c.onForestMuted, rejete: theme.c.riskOnForest };
  const name = (a: CommunityAgreement) => <NameCell Icon={Handshake} title={a.community_name ?? `n° ${a.community_org_id}`} detail={a.ccc_ref} />;
  const dot = (a: CommunityAgreement) => <StateDot color={color[a.status]} label={u.agreementStatus[a.status] ?? a.status} />;
  return (
    <RegisterPage
      testID="agreements"
      {...state}
      total={String(all.length)}
      heading={u.agreementsCount(state.ready ? all.length : 2)}
      note={total ? `${u.totalContribution} : ${fcfa(total)}` : undefined}
      cells={{
        title: fr.ministry.cols.state,
        selected: status,
        onSelect: (key) => setStatus(status === key ? null : key),
        items: AGREEMENT_STATUSES.map((key) => ({ key, testID: `agreement-${key}`, label: u.agreementStatuses[key], count: of(key).length, color: onBand[key] })),
      }}
      sides={[]}
      title={status ? fr.ministry.panel.results(of(status).length) : u.allAgreements}
      active={activeFilters(
        ["status", status && u.agreementStatuses[status], () => setStatus(null)],
      )}
      onClear={status ? () => setStatus(null) : undefined}
      rows={of(status)}
      rowKey={(a) => String(a.id)}
      rowTestID={(a) => `decide-agreement-${a.id}`}
      onOpen={setOpened}
      columns={[
        { key: "community", title: u.community, flex: 2, sortValue: (a) => a.community_name, render: name },
        { key: "title", title: u.title, flex: 1.4, sortValue: (a) => a.title_ref, render: (a) => <TextCell text={a.title_ref} /> },
        { key: "amount", title: u.contribution, width: 170, align: "right", sortValue: (a) => a.contribution_fcfa, render: (a) => <TextCell right numeric text={fcfa(a.contribution_fcfa)} /> },
        { key: "state", title: fr.ministry.cols.state, width: 120, sortValue: (a) => a.status, render: dot },
      ]}
      phoneRow={(a) => (
        <>
          {name(a)}
          <Txt variant="caption" tone="muted">
            {[a.title_ref, fcfa(a.contribution_fcfa)].filter(Boolean).join(" · ")}
          </Txt>
          {dot(a)}
        </>
      )}
      empty={all.length ? u.noMatch : u.noAgreements}
    >
      {opened ? (
        <AgreementSheet
          agreement={opened}
          onClose={() => setOpened(null)}
          onSaved={() => {
            setOpened(null);
            state.onReload();
          }}
        />
      ) : null}
    </RegisterPage>
  );
}

function AgreementSheet({ agreement: a, onClose, onSaved }: { agreement: CommunityAgreement; onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const toVerify = a.status === "soumis";
  const choices: AgreementStatus[] = toVerify ? ["actif", "rejete"] : a.status === "rejete" ? [] : ["actif", "suspendu", "clos"];
  const [status, setStatus] = useState<AgreementStatus | null>(toVerify ? null : a.status);
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!status) return setError(u.chooseConclusion);
    if (status === "rejete" && !motif.trim()) return setError(u.motifRequired);
    setBusy(true);
    setError(null);
    try {
      await decideCommunityAgreement(a.id, { status, motif: motif.trim() || null });
      onSaved();
    } catch (err) {
      setError(serverDetail(err, u.error));
      setBusy(false);
    }
  };

  return (
    <RecordSheet
      Icon={Handshake}
      title={a.community_name ?? u.community}
      subtitle={[a.ccc_ref, u.agreementStatus[a.status]].filter(Boolean).join(" · ")}
      onClose={onClose}
      testID="agreement-sheet"
      footer={choices.length ? <Button testID="agreement-decision-submit" label={u.record} compact loading={busy} onPress={() => void submit()} /> : undefined}
    >
      <View>
        <KeyValue label={u.title} value={a.title_ref ?? "—"} />
        <KeyValue label={u.signedOn} value={a.ccc_signed_at ? frDate(a.ccc_signed_at) : "—"} />
        <KeyValue label={u.fdlRate} value={a.fdl_rate_fcfa_m3 != null ? a.fdl_rate_fcfa_m3.toLocaleString("fr-FR") : "—"} />
        {a.annual_volume_m3 != null ? <KeyValue label={u.annualVolume} value={a.annual_volume_m3.toLocaleString("fr-FR")} /> : null}
        {a.contribution_fcfa != null ? <KeyValue label={u.contribution} value={fcfa(a.contribution_fcfa)} /> : null}
        {a.decision_motif ? <KeyValue label={u.motif} value={a.decision_motif} /> : null}
      </View>
      <ProofFiles type="agreement" id={a.id} />
      {choices.length ? (
        <View style={s.block}>
          <Txt variant="heading">{toVerify ? u.verification : u.followUp}</Txt>
          <View style={s.chips}>
            {choices.map((k) => (
              <Chip key={k} testID={`agreement-status-${k}`} label={toVerify ? u.agreementConclusion[k] : u.agreementStatus[k]} on={status === k} onPress={() => setStatus(k)} />
            ))}
          </View>
          <FormField testID="agreement-motif" label={status === "rejete" ? u.motifMandatory : u.motif} value={motif} onChangeText={setMotif} />
        </View>
      ) : null}
      {error ? <Txt tone="risk">{error}</Txt> : null}
    </RecordSheet>
  );
}

const allDiligence = () => listEudrDiligence();

function Diligence() {
  const theme = useTheme();
  const { all, ...state } = useRows<EudrDiligence>(allDiligence);
  const [status, setStatus] = useState<Finding | null>(null);
  const [opened, setOpened] = useState<EudrDiligence | null>(null);
  const of = (s: Finding | null) => all.filter((d) => !s || findingOf(d) === s);
  const color: Record<Finding, string> = { outside: theme.c.risk, missing: theme.c.gold, located: theme.c.ok, empty: theme.c.muted };
  const onBand: Record<Finding, string> = { outside: theme.c.riskOnForest, missing: theme.c.goldBright, located: theme.c.okOnForest, empty: theme.c.onForestMuted };
  const name = (d: EudrDiligence) => <NameCell Icon={Globe} title={d.parcel_label} detail={d.title_ref} />;
  const dot = (d: EudrDiligence) => <StateDot color={color[findingOf(d)]} label={u.findingOne[findingOf(d)]} />;
  return (
    <RegisterPage
      testID="diligence"
      {...state}
      total={String(all.length)}
      heading={u.diligenceCount(state.ready ? all.length : 2)}
      cells={{
        title: fr.ministry.cols.state,
        selected: status,
        onSelect: (key) => setStatus(status === key ? null : key),
        items: FINDINGS.map((key) => ({ key, testID: `eudr-filter-${key}`, label: u.findings[key], count: of(key).length, color: onBand[key] })),
      }}
      sides={[]}
      title={status ? fr.ministry.panel.results(of(status).length) : u.allDiligence}
      active={activeFilters(
        ["status", status && u.findings[status], () => setStatus(null)],
      )}
      onClear={status ? () => setStatus(null) : undefined}
      rows={of(status)}
      rowKey={(d) => String(d.id)}
      rowTestID={(d) => `decide-diligence-${d.id}`}
      onOpen={setOpened}
      columns={[
        { key: "parcel", title: u.parcel, flex: 2, sortValue: (d) => d.parcel_label, render: name },
        { key: "org", title: fr.ministry.cols.org, flex: 1.6, sortValue: (d) => d.org_name, render: (d) => <TextCell text={d.org_name} /> },
        {
          key: "stems",
          title: u.geolocated,
          flex: 1.3,
          sortValue: (d) => d.geolocated_stem_count,
          render: (d) => (
            <TextCell
              numeric
              text={u.ofStems(d.geolocated_stem_count, d.felled_stem_count)}
              note={d.outside_parcel_stem_count ? u.outside(d.outside_parcel_stem_count) : null}
              tone={d.outside_parcel_stem_count ? "risk" : "ink"}
            />
          ),
        },
        { key: "state", title: fr.ministry.cols.state, width: 170, sortValue: (d) => FINDINGS.indexOf(findingOf(d)), render: dot },
      ]}
      phoneRow={(d) => (
        <>
          {name(d)}
          <Txt variant="caption" tone="muted">
            {[d.org_name, `${u.geolocated} : ${u.ofStems(d.geolocated_stem_count, d.felled_stem_count)}`].filter(Boolean).join(" · ")}
          </Txt>
          {dot(d)}
        </>
      )}
      empty={all.length ? u.noMatch : u.noDiligence}
    >
      {opened ? (
        <DiligenceSheet diligence={opened} onClose={() => setOpened(null)} />
      ) : null}
    </RegisterPage>
  );
}

function DiligenceSheet({ diligence: d, onClose }: { diligence: EudrDiligence; onClose: () => void }) {
  const theme = useTheme();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportPdf = async () => {
    setExporting(true);
    setError(null);
    try {
      await sharePdf(await exportDiligencePdf(d.id));
    } catch {
      setError(fr.timber.exportError);
    } finally {
      setExporting(false);
    }
  };

  return (
    <RecordSheet
      Icon={Globe}
      title={d.parcel_label}
      subtitle={[d.org_name, u.findingOne[findingOf(d)]].filter(Boolean).join(" · ")}
      onClose={onClose}
      testID="diligence-sheet"
      footer={
        <Button
          testID={`diligence-pdf-${d.id}`}
          label={fr.timber.exportPdf}
          variant="secondary"
          compact
          loading={exporting}
          onPress={() => void exportPdf()}
          icon={<FileDown size={16} color={theme.c.olive} />}
        />
      }
    >
      <View>
        <KeyValue label={u.title} value={d.title_ref ?? "—"} />
        <KeyValue label={u.felled} value={String(d.felled_stem_count)} />
        <KeyValue label={u.geolocated} value={String(d.geolocated_stem_count)} />
        <KeyValue label={u.insideParcel} value={String(d.inside_parcel_stem_count)} />
        <KeyValue label={u.outsideParcel} value={String(d.outside_parcel_stem_count)} />
      </View>
      <EudrStems diligenceId={d.id} />
      <Txt variant="small" tone="muted">
        {u.diligenceAbout}
      </Txt>
      {error ? <Txt tone="risk">{error}</Txt> : null}
    </RecordSheet>
  );
}

interface Props {
  initialTab?: FiscalTab;
  initialDues?: DueStatus | null;
  onTab?: (tab: FiscalTab) => void;
  certificationFilters?: CertificationFilters;
  onCertificationFilters?: (filters: CertificationFilters) => void;
  onOpenCertification?: (id: number) => void;
}

/** Tax dues, optional certificates (they set the area tax rate), agreements with the communities and EUDR diligence. */
export default function FiscalScreen({ initialTab = "dues", initialDues, onTab, certificationFilters, onCertificationFilters, onOpenCertification }: Props) {
  const s = useStyles();
  const [tab, setOwnTab] = useState<FiscalTab>(initialTab);
  const setTab = (next: FiscalTab) => {
    setOwnTab(next);
    onTab?.(next);
  };
  const inTopBar = useDesktopTopTabs(TABS.map((x) => ({ ...x, active: x.key === tab, onPress: () => setTab(x.key) })));
  return (
    <View style={s.screen}>
      {inTopBar ? null : (
        <View style={s.tabs}>
          <SlimTabs options={TABS} value={tab} onChange={setTab} />
        </View>
      )}
      {tab === "dues" ? (
        <Dues initialStatus={initialDues} />
      ) : tab === "certs" ? (
        <CertificationsScreen initialFilters={certificationFilters} onFilters={onCertificationFilters} onOpen={(id) => onOpenCertification?.(id)} />
      ) : tab === "ccc" ? (
        <Agreements />
      ) : (
        <Diligence />
      )}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  tabs: { paddingHorizontal: th.space.lg, backgroundColor: th.c.surface },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.xs },
  block: { gap: th.space.sm },
}));
