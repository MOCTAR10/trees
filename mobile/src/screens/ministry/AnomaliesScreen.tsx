import { FileDown, OctagonAlert, TriangleAlert } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { AdminAnomaly, AnomalyReviewStatus, AnomalySeverity, listAdminAnomalies, reviewAnomaly } from "../../api/client";
import { frDate } from "../../design/format";
import { useTheme } from "../../design/ThemeProvider";
import { Button, KeyValue, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportAnomaliesPdf, sharePdf } from "../../pdf";
import { haptic } from "../../utils/haptics";
import { FormField } from "./FormSheet";
import RecordSheet from "./RecordSheet";
import { activeFilters } from "./FilterPanel";
import RegisterPage, { NameCell, StateDot, TextCell } from "./RegisterPage";

const u = fr.anomaly;
const REVIEWS: AnomalyReviewStatus[] = ["ouverte", "traitee", "ecartee"];
const SEVERITIES: AnomalySeverity[] = ["hard", "warning"];

const keyOf = (i: AdminAnomaly) => `${i.type}-${i.subject_key}`;
const typeOf = (i: AdminAnomaly) => u.type[i.type] ?? i.label;
const says = (i: AdminAnomaly) => (i.detail.startsWith(i.subject) ? i.detail : `${i.subject} — ${i.detail}`);
const place = (i: AdminAnomaly) => [i.title_ref, i.aac_label].filter(Boolean).join(" · ") || null;

export interface AnomalyFilters {
  severity: AnomalySeverity | null;
  type: string | null;
  review: AnomalyReviewStatus | null;
}
const NONE: AnomalyFilters = { severity: null, type: null, review: null };

function AnomalySheet({ item, onClose, onDone }: { item: AdminAnomaly; onClose: () => void; onDone: () => void }) {
  const [dismissing, setDismissing] = useState(false);
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const review = async (status: AnomalyReviewStatus, reason?: string) => {
    setBusy(true);
    setError(null);
    try {
      await reviewAnomaly({
        anomaly_type: item.type,
        subject_key: item.subject_key,
        status,
        decision_motif: reason ?? null,
        title_id: item.title_id,
        aac_id: item.aac_id,
        org_id: item.org_id,
      });
      onDone();
    } catch {
      setError(u.error);
      setBusy(false);
    }
  };
  const dismiss = () => {
    if (!motif.trim()) setError(u.motifRequired);
    else void review("ecartee", motif.trim());
  };

  const footer =
    item.review_status !== "ouverte" ? (
      <Button testID="anomaly-reopen" label={u.reopen} variant="secondary" compact loading={busy} onPress={() => void review("ouverte")} />
    ) : dismissing ? (
      <>
        <Button label={fr.ministry.cancel} variant="ghost" compact onPress={() => setDismissing(false)} />
        <Button testID="anomaly-motif-submit" label={u.dismissConfirm} variant="danger" compact loading={busy} onPress={dismiss} />
      </>
    ) : (
      <>
        <Button testID="anomaly-dismiss" label={u.dismiss} variant="secondary" compact disabled={busy} onPress={() => setDismissing(true)} />
        <Button testID="anomaly-ack" label={u.acknowledge} compact loading={busy} onPress={() => void review("traitee")} />
      </>
    );

  return (
    <RecordSheet
      Icon={item.severity === "hard" ? OctagonAlert : TriangleAlert}
      title={typeOf(item)}
      subtitle={`${u.severityOne[item.severity]} · ${u.review[item.review_status] ?? item.review_status}`}
      onClose={onClose}
      footer={footer}
      testID="anomaly-sheet"
    >
      <Txt bold>{says(item)}</Txt>
      <View>
        {item.org_name ? <KeyValue label={fr.ministry.cols.org} value={item.org_name} /> : null}
        {item.title_ref ? <KeyValue label={fr.timber.title} value={item.title_ref} /> : null}
        {item.aac_label ? <KeyValue label={fr.timber.aac} value={item.aac_label} /> : null}
        {item.detected_at ? <KeyValue label={u.detectedAt} value={frDate(item.detected_at)} /> : null}
        {item.review_motif ? <KeyValue label={fr.fiscal.motif} value={item.review_motif} /> : null}
      </View>
      {dismissing ? <FormField testID="anomaly-motif" label={u.motif} value={motif} onChangeText={setMotif} autoFocus /> : null}
      {error ? <Txt tone="risk">{error}</Txt> : null}
    </RecordSheet>
  );
}

/** Register of what the rules found: what to examine first, then the decision on each. */
export default function AnomaliesScreen({ initialFilters }: { initialFilters?: Partial<AnomalyFilters> }) {
  const theme = useTheme();
  const [items, setItems] = useState<AdminAnomaly[] | null>(null);
  const [filters, setFilters] = useState<AnomalyFilters>({ ...NONE, ...initialFilters });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [opened, setOpened] = useState<AdminAnomaly | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setItems((await listAdminAnomalies()) ?? []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const all = items ?? [];
  const q = query.trim().toLowerCase();
  const found = q ? all.filter((i) => [typeOf(i), i.subject, i.detail, i.org_name, place(i)].some((v) => v?.toLowerCase().includes(q))) : all;
  const match = (i: AdminAnomaly, f: AnomalyFilters) =>
    (!f.severity || i.severity === f.severity) && (!f.type || i.type === f.type) && (!f.review || i.review_status === f.review);
  const count = (next: Partial<AnomalyFilters>) => found.filter((i) => match(i, { ...filters, ...next })).length;
  const pick = (next: Partial<AnomalyFilters>) => () => {
    haptic("select");
    setFilters({ ...filters, ...next });
  };
  const order = (i: AdminAnomaly) => (i.review_status === "ouverte" ? 0 : 2) + (i.severity === "hard" ? 0 : 1);
  const shown = found.filter((i) => match(i, filters)).sort((a, b) => order(a) - order(b));
  const types = [...new Set(all.map((i) => i.type))];
  const open = all.filter((i) => i.review_status === "ouverte");
  const hard = open.filter((i) => i.severity === "hard").length;
  const color: Record<string, string> = { ouverte: theme.c.gold, traitee: theme.c.ok, ecartee: theme.c.muted };
  const onBand: Record<AnomalyReviewStatus, string> = { ouverte: theme.c.goldBright, traitee: theme.c.okOnForest, ecartee: theme.c.onForestMuted };

  const exportPdf = async () => {
    setExporting(true);
    setExportError(false);
    try {
      await sharePdf(await exportAnomaliesPdf());
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };
  const name = (i: AdminAnomaly) => (
    <NameCell Icon={i.severity === "hard" ? OctagonAlert : TriangleAlert} tone={i.severity === "hard" ? "risk" : "forest"} title={typeOf(i)} detail={says(i)} />
  );
  const state = (i: AdminAnomaly) => <StateDot color={color[i.review_status]} label={u.review[i.review_status] ?? i.review_status} />;

  return (
    <RegisterPage
      testID="anomalies"
      total={String(open.length)}
      heading={u.toExamine(open.length)}
      note={u.hardAmong(hard)}
      cells={{
        title: fr.ministry.cols.state,
        selected: filters.review,
        onSelect: (key) => pick({ review: filters.review === key ? null : key })(),
        items: REVIEWS.map((key) => ({ key, testID: `anomaly-review-${key}`, label: u.reviews[key], count: count({ review: key }), color: onBand[key] })),
      }}
      sides={[
        {
          title: u.severity,
          options: [
            { key: "all", testID: "anomaly-filter-all", label: u.all, count: count({ severity: null }), on: !filters.severity, onPress: pick({ severity: null }) },
            ...SEVERITIES.map((key) => ({
              key,
              testID: `anomaly-filter-${key}`,
              label: u[key],
              count: count({ severity: key }),
              on: filters.severity === key,
              onPress: pick({ severity: filters.severity === key ? null : key }),
            })),
          ],
        },
        {
          title: u.finding,
          options: types.map((key) => ({
            key,
            testID: `anomaly-type-${key}`,
            label: u.type[key] ?? all.find((i) => i.type === key)?.label ?? key,
            count: count({ type: key }),
            on: filters.type === key,
            onPress: pick({ type: filters.type === key ? null : key }),
          })),
        },
      ].filter((side) => side.options.length)}
      title={q || filters.severity || filters.type || filters.review ? fr.ministry.panel.results(shown.length) : u.title}
      active={activeFilters(
        ["review", filters.review && u.reviews[filters.review], pick({ review: null })],
        ["severity", filters.severity && u[filters.severity], pick({ severity: null })],
        ["type", filters.type && (u.type[filters.type] ?? all.find((i) => i.type === filters.type)?.label ?? filters.type), pick({ type: null })],
      )}
      onClear={
        q || filters.severity || filters.type || filters.review
          ? () => {
              setFilters(NONE);
              setQuery("");
            }
          : undefined
      }
      search={{ value: query, onChange: setQuery, placeholder: u.search }}
      action={
        <Button
          testID="anomaly-export"
          label={exporting ? fr.common.exporting : u.export}
          variant="secondary"
          compact
          loading={exporting}
          disabled={!all.length}
          onPress={() => void exportPdf()}
          icon={<FileDown size={16} color={theme.c.olive} />}
          style={{ minHeight: 44 }}
        />
      }
      notice={exportError ? <Txt tone="risk">{fr.timber.exportError}</Txt> : null}
      rows={shown}
      rowKey={keyOf}
      rowTestID={(i) => `anomaly-${keyOf(i)}`}
      onOpen={setOpened}
      columns={[
        { key: "type", title: u.finding, flex: 2.4, sortValue: typeOf, render: name },
        { key: "org", title: fr.ministry.cols.org, flex: 1.6, sortValue: (i) => i.org_name, render: (i) => <TextCell text={i.org_name} note={place(i)} /> },
        { key: "date", title: u.detectedAt, width: 116, sortValue: (i) => i.detected_at, render: (i) => <TextCell numeric text={i.detected_at ? frDate(i.detected_at) : null} /> },
        { key: "state", title: fr.ministry.cols.state, width: 120, sortValue: (i) => i.review_status, render: state },
      ]}
      phoneRow={(i) => (
        <>
          {name(i)}
          <Txt variant="caption" tone="muted">
            {[i.org_name, i.detected_at && frDate(i.detected_at)].filter(Boolean).join(" · ")}
          </Txt>
          {state(i)}
        </>
      )}
      ready={items != null}
      loading={loading}
      error={error}
      onReload={() => void load()}
      empty={all.length ? u.noMatch : u.noAnomalies}
    >
      {opened ? (
        <AnomalySheet
          item={opened}
          onClose={() => setOpened(null)}
          onDone={() => {
            setOpened(null);
            void load();
          }}
        />
      ) : null}
    </RegisterPage>
  );
}
