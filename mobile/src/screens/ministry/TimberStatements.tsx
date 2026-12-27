import { ChevronLeft, ChevronRight, FileDown } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

import { getStatement, Statement, StatementAac, StatementSpecies } from "../../api/client";
import { BarList } from "../../design/charts";
import { dec } from "../../design/format";
import { DataTable, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Segmented, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportStatementPdf, sharePdf } from "../../pdf";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import Panel from "./Panel";
import SectionHead from "./SectionHead";
import StickyBand, { THIN_SCROLL, useBandFold } from "./StickyBand";

const t = fr.traceability;
const QUARTERS = [
  { key: "0", label: t.allQuarters },
  ...[1, 2, 3, 4].map((q) => ({ key: String(q), label: `T${q}` })),
];

/** Periodic statement of the fellings: opens on the current year, follows the year and quarter chosen. */
export default function TimberStatements() {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { folded, onScroll } = useBandFold();
  useDesktopBleed();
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

  const felled = data?.totals.stems_felled ?? 0;
  const period = q ? t.quarterOf(q, year) : t.wholeYear(year);
  const figures = [
    { key: "volume", value: data && dec(data.totals.estimated_volume_m3), unit: "m³", label: t.estimatedVolume },
    { key: "moved", value: data && dec(data.transport.volume_m3), unit: "m³", label: t.transportVolume },
    { key: "slips", value: data && String(data.transport.documents), label: t.transportDocs },
    {
      key: "rate",
      value: data && String(Math.round(data.transformation_rate * 100)),
      unit: "%",
      label: t.transformationRate,
      note: felled ? t.transformedOf(Math.round((data?.transformation_rate ?? 0) * felled), felled) : undefined,
    },
  ];

  const summary = (
    <View style={[s.count, desktop && s.flex]} testID={data ? "statement-felled" : undefined}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
      >
        {data ? felled.toLocaleString("fr-FR") : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {t.felledOver(data ? felled : 2)}
        </Txt>
        <Txt variant="small" style={s.soft}>
          {period}
        </Txt>
      </View>
    </View>
  );
  const cells = (
    <View style={[s.cells, desktop ? s.cellsDesktop : s.cellsPhone, folded && s.cellsFolded]}>
      {figures.map((f, i) => (
        <View key={f.key} style={[s.cell, desktop ? s.cellDesktop : s.cellPhone, desktop && i > 0 && s.cellRule, !desktop && i % 2 === 1 && s.cellRule, !desktop && i > 1 && s.cellTop]}>
          <Txt variant={folded ? "heading" : "title"} numeric tone="onForest" numberOfLines={1}>
            {f.value ?? "–"}
            {f.unit && data ? <Txt variant="small" style={s.soft}>{` ${f.unit}`}</Txt> : null}
          </Txt>
          <Txt variant="caption" style={s.soft} numberOfLines={folded ? 1 : 2}>
            {f.label}
          </Txt>
          {f.note && !folded ? (
            <Txt variant="caption" style={s.soft} numberOfLines={1}>
              {f.note}
            </Txt>
          ) : null}
        </View>
      ))}
    </View>
  );

  const tools = (
    <View style={s.tools}>
      <View style={s.year}>
        {step(-1)}
        <Txt variant="title" numeric testID="statement-year">
          {String(year)}
        </Txt>
        {step(1)}
      </View>
      <View style={[s.quarters, desktop && s.quartersDesktop]}>
        <Segmented testID="quarter" options={QUARTERS} value={quarter} onChange={setQuarter} />
      </View>
      {desktop ? <View style={s.flex} /> : null}
      <Button
        testID="export-statement"
        label={exporting ? fr.common.exporting : t.exportStatement}
        variant="secondary"
        compact
        disabled={!data}
        loading={exporting}
        onPress={() => void exportPdf()}
        icon={<FileDown size={16} color={theme.c.olive} />}
        style={{ minHeight: 44 }}
      />
    </View>
  );

  const volume = data?.by_species.reduce((sum, e) => sum + (e.volume_m3 ?? 0), 0) ?? 0;
  const part = (e: StatementSpecies) => (volume ? ((e.volume_m3 ?? 0) / volume) * 100 : 0);
  const species = !data ? null : !data.by_species.length ? (
    <Card style={s.empty}>
      <Txt tone="muted">{t.statementEmpty}</Txt>
    </Card>
  ) : desktop ? (
    <DataTable
      official
      testID="statement-species"
      rows={data.by_species}
      rowKey={(e) => e.species}
      columns={[
        {
          key: "species",
          title: t.speciesCols.species,
          flex: 1.6,
          render: (e) => (
            <Txt variant="small" bold>
              {e.species}
            </Txt>
          ),
        },
        { key: "logs", title: t.speciesCols.logs, width: 90, align: "right", render: (e) => <Txt variant="small" numeric>{String(e.stems)}</Txt> },
        {
          key: "volume",
          title: t.speciesCols.volume,
          width: 130,
          align: "right",
          render: (e) => <Txt variant="small" numeric>{`${dec(e.volume_m3 ?? 0)} m³`}</Txt>,
        },
        {
          key: "share",
          title: t.speciesCols.share,
          flex: 1.4,
          align: "right",
          render: (e) => (
            <View style={s.share}>
              <View style={s.track}>
                <View style={[s.fill, { width: `${part(e)}%` }]} />
              </View>
              <Txt variant="small" numeric style={s.shareText}>
                {`${Math.round(part(e))} %`}
              </Txt>
            </View>
          ),
        },
      ]}
    />
  ) : (
    <Card>
      <BarList
        data={data.by_species.map((e) => ({ label: e.species, sub: fr.timber.logs(e.stems), value: e.volume_m3 ?? 0, text: `${dec(e.volume_m3 ?? 0)} m³` }))}
        formatValue={(v) => `${dec(v)} m³`}
      />
    </Card>
  );
  const possibilityOf = (b: StatementAac) => (b.possibility_m3 != null ? `${b.possibility_m3.toLocaleString("fr-FR")} m³` : "—");
  const gapOf = (b: StatementAac) =>
    b.gap_pct == null ? "—" : `${dec(100 + b.gap_pct)} %${b.to_check ? ` · ${t.toCheck}` : ""}`;
  const blocks = data?.by_aac?.length ? (
    <View style={s.stack} testID="statement-aacs">
      <SectionHead title={t.byAac} />
      {desktop ? (
        <DataTable
          official
          testID="statement-aac-table"
          rows={data.by_aac}
          rowKey={(b) => String(b.aac_id)}
          columns={[
            {
              key: "aac",
              title: t.aacCols.aac,
              flex: 1.8,
              render: (b) => (
                <View>
                  <Txt variant="small" bold>
                    {b.label}
                  </Txt>
                  {b.org_name ? (
                    <Txt variant="caption" tone="muted">
                      {b.org_name}
                    </Txt>
                  ) : null}
                </View>
              ),
            },
            { key: "trees", title: t.aacCols.trees, width: 80, align: "right", render: (b) => <Txt variant="small" numeric>{String(b.total_stems)}</Txt> },
            { key: "volume", title: t.aacCols.volume, width: 130, align: "right", render: (b) => <Txt variant="small" numeric>{`${dec(b.total_m3)} m³`}</Txt> },
            { key: "possibility", title: t.aacCols.possibility, width: 130, align: "right", render: (b) => <Txt variant="small" numeric>{possibilityOf(b)}</Txt> },
            {
              key: "gap",
              title: t.aacCols.gap,
              width: 170,
              align: "right",
              render: (b) => (
                <Txt variant="small" numeric bold={b.to_check} tone={b.to_check ? "warn" : "ink"}>
                  {gapOf(b)}
                </Txt>
              ),
            },
          ]}
        />
      ) : (
        <Card>
          {data.by_aac.map((b) => (
            <View key={b.aac_id}>
              <Txt variant="small" bold>
                {b.label}
              </Txt>
              <Txt variant="caption" tone={b.to_check ? "warn" : "muted"}>
                {[`${dec(b.total_m3)} m³`, `${t.aacCols.possibility.toLowerCase()} ${possibilityOf(b)}`, `${t.aacCols.gap.toLowerCase()} ${gapOf(b)}`].join(" · ")}
              </Txt>
            </View>
          ))}
        </Card>
      )}
      <Txt variant="caption" tone="muted">
        {t.aacNote}
      </Txt>
    </View>
  ) : null;
  const abandoned = data?.abandoned.length ? (
    <Panel title={t.abandonedTitle}>
      <BarList data={data.abandoned.map((a) => ({ label: a.label, value: a.count }))} />
    </Panel>
  ) : null;

  const body = (
    <>
      {tools}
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
          <SectionHead title={t.bySpecies} />
          <View style={desktop ? s.columns : s.stack}>
            <View style={[s.stack, desktop && s.flex]}>
              {species}
              <Txt variant="caption" tone="muted">
                {t.estNote}
              </Txt>
            </View>
            {abandoned ? <View style={desktop && s.aside}>{abandoned}</View> : null}
          </View>
          {blocks}
        </>
      )}
    </>
  );

  return desktop ? (
    <ScrollView style={[s.screen, THIN_SCROLL]} contentContainerStyle={s.page} onScroll={onScroll} scrollEventThrottle={16} testID="timber-statements">
      <StickyBand folded={folded}>
        {summary}
        {cells}
      </StickyBand>
      <View style={s.body}>{body}</View>
    </ScrollView>
  ) : (
    <ScrollView style={s.screen} contentContainerStyle={s.content} testID="timber-statements">
      <View style={s.bandCard}>
        {summary}
        {cells}
      </View>
      {body}
    </ScrollView>
  );
}

const LINE = "rgba(255,255,255,0.18)";

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  page: { paddingBottom: 56 },
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  body: { width: "100%", maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl, alignSelf: "center", gap: th.space.lg, padding: th.space.xl },
  flex: { flex: 1, minWidth: 0 },
  white: { color: th.c.onForest },
  soft: { color: th.c.onForestMuted },
  bandCard: { backgroundColor: th.c.forestDeep, borderRadius: th.radius.md, padding: th.space.lg, gap: th.space.lg },
  count: { flexDirection: "row", alignItems: "center", gap: th.space.lg },
  figure: { fontSize: 44, lineHeight: 50 },
  figureDesktop: { fontSize: 64, lineHeight: 70 },
  figureFolded: { fontSize: 32, lineHeight: 38 },
  cells: { flexDirection: "row", borderRadius: th.radius.md, borderWidth: 1, borderColor: LINE, backgroundColor: "rgba(255,255,255,0.05)" },
  cellsDesktop: { flexShrink: 0 },
  cellsPhone: { flexWrap: "wrap" },
  cellsFolded: { borderColor: "transparent", backgroundColor: "transparent" },
  cell: { paddingHorizontal: th.space.md, paddingVertical: th.space.sm },
  cellDesktop: { width: 150 },
  cellPhone: { width: "50%" },
  cellRule: { borderLeftWidth: 1, borderLeftColor: LINE },
  cellTop: { borderTopWidth: 1, borderTopColor: LINE },
  tools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.md },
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
  quarters: { flexGrow: 1, minWidth: 260 },
  quartersDesktop: { flexGrow: 0, width: 360 },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: th.space.xl },
  stack: { gap: th.space.md },
  aside: { width: 300 },
  empty: { padding: th.space.xl, borderRadius: th.radius.md },
  share: { flexDirection: "row", alignItems: "center", gap: th.space.md, alignSelf: "stretch", paddingLeft: th.space.lg },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: th.c.surface2, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: th.c.olive },
  shareText: { width: 44, textAlign: "right" },
}));
