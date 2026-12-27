import { ChevronLeft, ChevronRight, FileDown } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

import { getStatement, Statement } from "../../api/client";
import { BarList } from "../../design/charts";
import { dec } from "../../design/format";
import { CardGrid } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Segmented, Stat, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportStatementPdf, sharePdf } from "../../pdf";
import Panel from "./Panel";

const t = fr.traceability;
const QUARTERS = [
  { key: "0", label: t.allQuarters },
  ...[1, 2, 3, 4].map((q) => ({ key: String(q), label: `T${q}` })),
];

/** Periodic statement of the fellings: opens on the current year, follows the year and quarter chosen. */
export default function TimberStatements() {
  const theme = useTheme();
  const s = useStyles();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [quarter, setQuarter] = useState("0");
  const [data, setData] = useState<Statement | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const asked = useRef(0);
  const q = Number(quarter) || null;

  useEffect(() => {
    const mine = ++asked.current;
    setData(null);
    setError(false);
    setExportError(false);
    getStatement(year, q).then(
      (v) => mine === asked.current && setData(v),
      () => mine === asked.current && setError(true),
    );
  }, [year, q, retry]);

  const exportPdf = async () => {
    setExporting(true);
    setExportError(false);
    try {
      await sharePdf(await exportStatementPdf(year, q));
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };

  const step = (by: 1 | -1) => {
    const off = by > 0 && year >= thisYear;
    const Icon = by > 0 ? ChevronRight : ChevronLeft;
    return (
      <Pressable
        testID={by > 0 ? "year-next" : "year-previous"}
        onPress={() => setYear(year + by)}
        disabled={off}
        accessibilityRole="button"
        accessibilityLabel={`${t.year} ${year + by}`}
        style={[s.step, off && s.off]}
      >
        <Icon size={18} color={theme.c.olive} />
      </Pressable>
    );
  };

  return (
    <ScrollView contentContainerStyle={s.content} testID="timber-statements">
      <View style={s.tools}>
        <View style={s.year}>
          {step(-1)}
          <Txt variant="title" numeric testID="statement-year">
            {String(year)}
          </Txt>
          {step(1)}
        </View>
        <View style={s.quarters}>
          <Segmented testID="quarter" options={QUARTERS} value={quarter} onChange={setQuarter} />
        </View>
        <Button
          testID="export-statement"
          label={exporting ? fr.common.exporting : t.exportStatement}
          variant="secondary"
          compact
          disabled={!data}
          loading={exporting}
          onPress={() => void exportPdf()}
          icon={<FileDown size={16} color={theme.c.olive} />}
        />
      </View>
      {exportError ? (
        <Txt variant="small" tone="risk">
          {fr.timber.exportError}
        </Txt>
      ) : null}
      {error ? (
        <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => setRetry((n) => n + 1) }} />
      ) : !data ? (
        <ActivityIndicator color={theme.c.olive} />
      ) : (
        <>
          <Card style={s.figures}>
            <Stat testID="statement-felled" value={String(data.totals.stems_felled)} label={t.stemsFelled} />
            <Stat value={dec(data.totals.estimated_volume_m3)} unit="m³" label={t.estimatedVolume} />
            <Stat value={String(Math.round(data.transformation_rate * 100))} unit="%" label={t.transformationRate} />
            <Stat value={String(data.transport.documents)} label={t.transportDocs} />
            <Stat value={dec(data.transport.volume_m3)} unit="m³" label={t.transportVolume} />
          </Card>
          <Txt variant="caption" tone="muted">
            {t.estNote}
          </Txt>
          <CardGrid>
            <Panel title={t.bySpecies} official>
              {data.by_species.length ? (
                <BarList
                  data={data.by_species.map((e) => ({
                    label: e.species,
                    sub: fr.timber.logs(e.stems),
                    value: e.volume_m3 ?? 0,
                    text: `${dec(e.volume_m3 ?? 0)} m³`,
                  }))}
                  formatValue={(v) => `${dec(v)} m³`}
                />
              ) : (
                <Txt tone="muted">{t.statementEmpty}</Txt>
              )}
            </Panel>
            {data.abandoned.length ? (
              <Panel title={t.abandonedTitle}>
                <BarList data={data.abandoned.map((a) => ({ label: a.label, value: a.count }))} />
              </Panel>
            ) : null}
          </CardGrid>
        </>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  tools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.lg },
  year: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  step: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  off: { opacity: 0.35 },
  quarters: { flexGrow: 1, minWidth: 260, maxWidth: 420 },
  figures: { flexDirection: "row", flexWrap: "wrap", gap: th.space.lg, borderRadius: th.radius.md },
}));
