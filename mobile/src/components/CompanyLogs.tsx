import { FileText, MapPin } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";

import { AbandonCode, Df10Entry, listDf10, setDf10Abandon } from "../api/client";
import { dec, frDate } from "../design/format";
import { DataTable, useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { exportDf10Pdf, sharePdf } from "../pdf";
import CustodyScreen from "../screens/CustodyScreen";
import { Chip, FormField, FormSheet } from "../screens/ministry/FormSheet";
import { normalize as plain } from "../utils/text";
import { serverDetail } from "../utils/serverDetail";
import { treeLabel } from "../utils/trees";
import Badge, { Tone } from "./Badge";

const t = fr.traceability;
const STAGES = ["inventorie", "abattu", "transporte", "receptionne", "transforme"];
const ABANDON_CHOICES: AbandonCode[] = ["creux", "penche", "malade", "non_trouve", "protege", "hors_limite", "dommage", "autre"];

function stageTone(status: string): Tone {
  if (status === "transforme" || status === "receptionne") return "success";
  if (status === "abattu" || status === "transporte") return "accent";
  return "neutral";
}

const abandonReason = (x: Df10Entry) =>
  x.abandon_code ? [t.abandonCode[x.abandon_code] ?? x.abandon_label, x.df10_notes].filter(Boolean).join(" · ") : null;

function Stage({ entry }: { entry: Df10Entry }) {
  return entry.abandon_code ? (
    <Badge label={t.abandoned} tone="warning" />
  ) : (
    <Badge label={t.registryStatus[entry.status] ?? entry.status} tone={stageTone(entry.status)} />
  );
}

/** One register of the company's trees and logs: filtered, searched, each one opened to follow it. */
export default function CompanyLogs() {
  const s = useStyles();
  const theme = useTheme();
  const desktop = useDesktop();
  const [entries, setEntries] = useState<Df10Entry[] | null>(null);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [aac, setAac] = useState<number | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState<Df10Entry | "nearby" | null>(null);
  const [abandoning, setAbandoning] = useState<Df10Entry | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      setEntries(await listDf10());
    } catch (err) {
      console.error("logs load failed", err);
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => entries ?? [], [entries]);
  const words = plain(query.trim().replace(/^n[°o]?\s*(?=\d)/i, ""));
  const inAac = rows.filter(
    (x) =>
      (aac == null || x.aac_id === aac) &&
      (!words || (/^\d+$/.test(words) && x.painted_number ? x.painted_number.startsWith(words) : [treeLabel(x), x.species_common, x.species_scientific_name].some((v) => v && plain(v).includes(words)))),
  );
  const shown = inAac.filter((x) => stage == null || x.status === stage);
  const aacs = [...new Map(rows.filter((x) => x.aac_id != null).map((x) => [x.aac_id as number, x.aac_label ?? `AAC ${x.aac_id}`]))];

  const back = () => {
    setOpen(null);
    void load();
  };

  const exportPdf = async () => {
    setExporting(true);
    setMessage(null);
    try {
      await sharePdf(await exportDf10Pdf({ aac_id: aac, status: stage }));
    } catch (err) {
      console.error("logs export failed", err);
      setMessage(t.error);
    } finally {
      setExporting(false);
    }
  };

  if (open) {
    const entry = open === "nearby" ? null : open;
    const canAbandon = !!entry && entry.own !== false && !entry.abandon_code && ["inventorie", "abattu"].includes(entry.status);
    return (
      <View style={s.flex}>
        <View style={s.bar}>
          <Button testID="logs-back" compact variant="secondary" label={t.backToList} onPress={back} />
          {canAbandon ? <Button testID={`abandon-${entry.tree_code}`} compact variant="ghost" label={t.markAbandoned} onPress={() => setAbandoning(entry)} /> : null}
        </View>
        <CustodyScreen initialCode={entry?.tree_code} askNumber embedded={!!entry} />
        {abandoning ? (
          <AbandonSheet
            entry={abandoning}
            onClose={() => setAbandoning(null)}
            onSaved={() => {
              setAbandoning(null);
              setMessage(t.saved);
              back();
            }}
          />
        ) : null}
      </View>
    );
  }
  if (error) return <EmptyState tone="risk" message={t.error} action={{ label: fr.common.retry, onPress: () => void load() }} />;
  if (!entries) return <ActivityIndicator style={s.flex} color={theme.c.olive} />;

  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" testID="company-logs">
      <View style={s.head}>
        <Txt variant="small" tone="muted" style={s.about}>
          {t.logsAbout}
        </Txt>
        <Button testID="logs-nearby" compact label={t.inFront} icon={<MapPin size={16} color={theme.c.onOlive} />} onPress={() => setOpen("nearby")} />
        <Button
          testID="export-df10"
          compact
          variant="secondary"
          label={aac != null || stage != null ? t.exportFiltered : t.exportDf10}
          loading={exporting}
          icon={<FileText size={16} color={theme.c.olive} />}
          onPress={() => void exportPdf()}
        />
      </View>
      {message ? (
        <Txt variant="small" tone={message === t.saved ? "ok" : "risk"}>
          {message}
        </Txt>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState message={t.noLogs} />
      ) : (
        <>
          <TextInput
            testID="logs-search"
            style={s.search}
            value={query}
            onChangeText={setQuery}
            placeholder={t.searchTree}
            accessibilityLabel={t.searchTree}
            placeholderTextColor={theme.c.muted}
          />
          <View style={s.chips} testID="logs-stages">
            <Chip testID="status-all" label={`${t.filterAll} · ${inAac.length}`} on={stage == null} onPress={() => setStage(null)} />
            {STAGES.map((key) => {
              const n = inAac.filter((x) => x.status === key).length;
              return n || stage === key ? (
                <Chip key={key} testID={`status-${key}`} label={`${t.registryStatus[key]} · ${n}`} on={stage === key} onPress={() => setStage(stage === key ? null : key)} />
              ) : null;
            })}
          </View>
          {aacs.length > 1 ? (
            <View style={s.chips} testID="logs-aacs">
              <Chip testID="aac-all" label={t.allAacs} on={aac == null} onPress={() => setAac(null)} />
              {aacs.map(([id, label]) => (
                <Chip key={id} testID={`aac-${id}`} label={label} on={aac === id} onPress={() => setAac(aac === id ? null : id)} />
              ))}
            </View>
          ) : null}
          <Txt variant="caption" tone="muted" testID="logs-count">
            {shown.length === rows.length ? t.count(rows.length) : t.filterCount(shown.length, rows.length)}
          </Txt>
          {desktop ? (
            <DataTable
              testID="logs-table"
              rows={shown}
              rowKey={(x) => x.tree_code}
              rowTestID={(x) => `log-${x.tree_code}`}
              onRowPress={setOpen}
              empty={t.noMatch}
              columns={[
                { key: "number", title: t.logCols.number, sortValue: treeLabel, render: (x) => <Txt variant="small" bold>{treeLabel(x)}</Txt> },
                {
                  key: "species",
                  title: t.logCols.species,
                  flex: 2,
                  sortValue: (x) => x.species_scientific_name,
                  render: (x) => (
                    <>
                      <Txt variant="small">{x.species_common ?? x.species_scientific_name ?? "—"}</Txt>
                      {x.species_common ? (
                        <Txt variant="caption" tone="muted">
                          {x.species_scientific_name}
                        </Txt>
                      ) : null}
                      {abandonReason(x) ? (
                        <Txt variant="caption" tone="warn">
                          {abandonReason(x)}
                        </Txt>
                      ) : null}
                    </>
                  ),
                },
                {
                  key: "diameter",
                  title: t.logCols.diameter,
                  sortValue: (x) => x.measured_dbh_cm,
                  render: (x) => <Txt variant="small" numeric>{x.measured_dbh_cm != null ? `${dec(x.measured_dbh_cm)} cm` : "—"}</Txt>,
                },
                {
                  key: "aac",
                  title: t.logCols.aac,
                  flex: 2,
                  sortValue: (x) => x.aac_label,
                  render: (x) => (
                    <>
                      <Txt variant="small">{x.aac_label ?? "—"}</Txt>
                      {x.own === false ? (
                        <Txt variant="caption" tone="muted">
                          {t.received}
                        </Txt>
                      ) : null}
                    </>
                  ),
                },
                { key: "stage", title: t.logCols.stage, sortValue: (x) => STAGES.indexOf(x.status), render: (x) => <Stage entry={x} /> },
                { key: "felled", title: t.logCols.felled, sortValue: (x) => x.felled_at, render: (x) => <Txt variant="small">{x.felled_at ? frDate(x.felled_at) : "—"}</Txt> },
              ]}
            />
          ) : shown.length === 0 ? (
            <EmptyState message={t.noMatch} />
          ) : (
            shown.map((x) => (
              <Pressable key={x.tree_code} testID={`log-${x.tree_code}`} accessibilityRole="button" onPress={() => setOpen(x)}>
                <Card>
                  <View style={s.row}>
                    <Txt variant="small" bold style={s.flex}>
                      {treeLabel(x)}
                    </Txt>
                    <Stage entry={x} />
                  </View>
                  <Txt variant="caption" tone="muted">
                    {[x.species_common ?? x.species_scientific_name, x.measured_dbh_cm != null ? `Ø ${dec(x.measured_dbh_cm)} cm` : null, x.felled_at ? t.felledOn(frDate(x.felled_at)) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[x.aac_label, x.own === false ? t.received : null].filter(Boolean).join(" · ")}
                  </Txt>
                  {abandonReason(x) ? (
                    <Txt variant="caption" tone="warn">
                      {abandonReason(x)}
                    </Txt>
                  ) : null}
                </Card>
              </Pressable>
            ))
          )}
        </>
      )}
    </ScrollView>
  );
}

function AbandonSheet({ entry, onClose, onSaved }: { entry: Df10Entry; onClose: () => void; onSaved: () => void }) {
  const s = useStyles();
  const [code, setCode] = useState<AbandonCode>("creux");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setDf10Abandon(entry.tree_code, { abandon_code: code, notes: notes.trim() || null });
      onSaved();
    } catch (err) {
      console.error("abandon failed", err);
      setError(serverDetail(err, t.error));
      setBusy(false);
    }
  };

  return (
    <FormSheet visible title={`${t.abandonTitle} · ${treeLabel(entry)}`} submitLabel={t.abandon} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="abandon">
      {entry.status === "abattu" ? <Txt variant="small">{t.abandonFelledHint}</Txt> : null}
      <View style={s.chips}>
        {ABANDON_CHOICES.map((key) => (
          <Chip key={key} label={t.abandonCode[key]} on={code === key} onPress={() => setCode(key)} />
        ))}
      </View>
      <FormField label={t.notes} value={notes} onChangeText={setNotes} />
    </FormSheet>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  bar: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: th.space.sm, paddingHorizontal: th.space.lg, paddingTop: th.space.md },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  about: { flexGrow: 1, flexBasis: 320 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  search: {
    minHeight: 44,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 15,
    paddingHorizontal: th.space.md,
  },
}));
