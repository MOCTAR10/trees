import React from "react";
import { View } from "react-native";

import { DashboardOverview, StatusRollup } from "../../api/client";
import { BarList, ChartDatum, Gauge } from "../../design/charts";
import { dec, short } from "../../design/format";
import { useDesktop } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Palette } from "../../design/tokens";
import { Card, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

const d = fr.ministry.dash;

function num(n: number | null | undefined): number {
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

export const GRANTED = ["exploration", "provisoire", "actif"];

export function sumOf(map: Record<string, StatusRollup> | undefined, keys: string[], field: "count" | "surface_ha" | "possibility_m3"): number {
  return keys.reduce((sum, key) => sum + num(map?.[key]?.[field]), 0);
}

const STATUS_TONE: Record<string, keyof Palette> = {
  actif: "ok",
  ouvert: "ok",
  autorise: "olive",
  provisoire: "gold",
  exploration: "gold",
  prepare: "muted",
  demande: "info",
  soumis: "info",
  suspendu: "warn",
  ferme: "muted",
  expire: "risk",
  rejete: "risk",
  retire: "risk",
};

function statusData(map: Record<string, StatusRollup> | undefined, labels: Record<string, string>, c: Palette): ChartDatum[] {
  return Object.keys(labels)
    .filter((key) => num(map?.[key]?.count) > 0)
    .map((key) => ({ label: labels[key], value: num(map?.[key]?.count), color: c[STATUS_TONE[key] ?? "muted"] }));
}

/** Situation of the required pieces: an expired piece keeps the status « valide » in the register. */
function pieces(o: DashboardOverview, c: Palette): ChartDatum[] {
  const count = (key: string) => num(o.documents?.by_status?.[key]?.count);
  const lapsed = num(o.documents?.expired);
  return [
    { label: d.pieces.valide, value: Math.max(0, count("valide") - lapsed), color: c.ok },
    { label: d.pieces.soumis, value: count("soumis") + count("en_attente"), color: c.info },
    { label: d.pieces.expire, value: lapsed + count("expire"), color: c.risk },
    { label: d.pieces.manquant, value: count("manquant"), color: c.gold },
    { label: d.pieces.retour, value: count("rejete") + count("complement"), color: c.muted },
  ].filter((row, i) => i < 4 || row.value > 0);
}

function Section({ title, children, testID, flex }: { title: string; children: React.ReactNode; testID?: string; flex?: number }) {
  const s = useStyles();
  return (
    <Card style={[s.section, flex != null && { flex, minWidth: 0 }]} testID={testID}>
      <Txt variant="heading" accessibilityRole="header" numberOfLines={1}>
        {title}
      </Txt>
      {children}
    </Card>
  );
}

interface RatePart extends ChartDatum {
  /** What the figure counts, beside the label. */
  sub?: string;
}

interface RateProps {
  title: string;
  law: string;
  base: string;
  method: string;
  data: RatePart[];
  testID: string;
}

/** One rate: its legal basis, the dial, what it is made of and how it is worked out. */
function Rate({ title, law, base, method, data, testID }: RateProps) {
  const s = useStyles();
  const desktop = useDesktop();
  const total = data.reduce((sum, row) => sum + row.value, 0);
  return (
    <View style={[s.rate, desktop && s.flex]} testID={testID}>
      <View style={s.rateHead}>
        <Txt variant="heading" accessibilityRole="header" numberOfLines={1} style={s.onBand}>
          {title}
        </Txt>
        <Txt variant="caption" numberOfLines={1} style={s.gold}>
          {law}
        </Txt>
      </View>
      <View style={[s.rateBody, desktop && s.rateRow]}>
        <Gauge size={desktop ? 188 : 216} data={data} label={title} detail={base} testID={`gauge-${testID}`} />
        <View style={s.rows}>
          {data.map((row) => (
            <View key={row.label} style={[s.row, s.rowAbove]}>
              <View style={[s.swatch, { backgroundColor: row.color }]} />
              <Txt variant="small" numberOfLines={1} style={s.flex}>
                {row.label}
              </Txt>
              <Txt variant="caption" tone="muted" numeric numberOfLines={1}>
                {row.sub ?? (total > 0 ? `${dec((row.value / total) * 100, 0)} %` : "")}
              </Txt>
              <Txt variant="small" bold numeric numberOfLines={1} style={s.rateValue}>
                {row.text ?? String(row.value)}
              </Txt>
            </View>
          ))}
        </View>
      </View>
      <Txt variant="caption" tone="muted" numberOfLines={1} style={s.method}>
        {method}
      </Txt>
    </View>
  );
}

/** A register by status: its two key figures, then the band of statuses and what each one counts. */
function StatusBlock({
  title,
  figure,
  unit,
  figureLabel,
  part,
  total,
  partLabel,
  data,
  testID,
}: {
  title: string;
  figure: string;
  unit: string;
  figureLabel: string;
  part: number;
  total: number;
  partLabel: string;
  data: ChartDatum[];
  testID: string;
}) {
  const s = useStyles();
  return (
    <View style={s.block} testID={testID}>
      <Txt variant="heading" accessibilityRole="header" numberOfLines={1}>
        {title}
      </Txt>
      <View style={s.figures}>
        <View style={s.flex}>
          <Txt variant="title" numeric>
            {figure}
            <Txt variant="small" bold tone="muted">{` ${unit}`}</Txt>
          </Txt>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {figureLabel}
          </Txt>
        </View>
        <View style={s.flex}>
          <Txt variant="title" numeric>
            {String(part)}
            <Txt variant="small" bold tone="muted">{` ${d.outOfTotal(total)}`}</Txt>
          </Txt>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {partLabel}
          </Txt>
        </View>
      </View>
      <View style={s.band}>
        {data.map((row) => (
          <View key={row.label} style={{ flexGrow: row.value, flexBasis: 0, backgroundColor: row.color }} />
        ))}
      </View>
      <View style={s.statuses}>
        {data.map((row) => (
          <View key={row.label} style={s.status}>
            <View style={[s.swatch, { backgroundColor: row.color }]} />
            <Txt variant="caption" numberOfLines={1} style={s.shrink}>
              {row.label}
            </Txt>
            <Txt variant="caption" bold numeric>
              {String(row.value)}
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

export function SpeciesPanel({ overview: o }: { overview: DashboardOverview }) {
  const desktop = useDesktop();
  const species = o.harvest?.by_species ?? [];
  return species.length ? (
    <Section title={d.bySpecies} testID="panel-species" flex={desktop ? 2 : undefined}>
      <BarList
        steady={desktop}
        showShare
        limit={6}
        data={species.map((r) => ({
          label: r.common_name ?? r.species,
          sub: r.common_name ? r.species : undefined,
          value: num(r.volume_m3),
          text: `${short(num(r.volume_m3))} m³`,
        }))}
        formatValue={(v) => `${short(v)} m³`}
        testID="bars-species"
      />
    </Section>
  ) : null;
}

export function RatesPanel({ overview: o }: { overview: DashboardOverview }) {
  const s = useStyles();
  const { c } = useTheme();
  const desktop = useDesktop();
  const settled = num(o.taxes?.settled);
  const late = num(o.taxes?.overdue);
  const pending = Math.max(0, num(o.taxes?.dues_total) - settled - late);
  const lateAmount = num(o.taxes?.overdue_amount_fcfa);
  const settledAmount = num(o.taxes?.settled_amount_fcfa);
  const duesAmount = num(o.taxes?.dues_amount_fcfa);
  const amount = (label: string, value: number, count: number, color: string): RatePart => ({
    label,
    value,
    sub: d.dues(count),
    text: `${short(value)} FCFA`,
    color,
  });
  const filed = pieces(o, c);
  const withoutFile = num(o.documents?.without_file);
  return (
    <Card style={[s.register, desktop && s.registerRow]} testID="national-rates">
      <Rate
        title={d.recovery}
        law={d.law.recovery}
        base={d.ofDues(short(duesAmount))}
        method={d.method.recovery}
        data={[
          amount(d.settled, settledAmount, settled, c.ok),
          amount(d.duesPending, Math.max(0, duesAmount - settledAmount - lateAmount), pending, c.gold),
          amount(d.late, lateAmount, late, c.risk),
        ]}
        testID="panel-fiscal"
      />
      {desktop ? <View style={s.ruleTall} /> : null}
      <Rate
        title={d.docsValid}
        law={d.law.docs}
        base={d.ofDocs(filed.reduce((sum, row) => sum + row.value, 0))}
        method={withoutFile > 0 ? d.method.docsWithoutFile(withoutFile) : d.method.docs}
        data={filed}
        testID="panel-compliance"
      />
    </Card>
  );
}

/** Titles and cutting areas by status: two cards beside the provinces on a desktop, one on a phone. */
export function RegistryPanel({ overview: o, apart }: { overview: DashboardOverview; apart?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const titles = (
    <StatusBlock
      testID="status-titles"
      title={d.titlesName}
      figure={short(sumOf(o.titles?.by_status, GRANTED, "surface_ha"))}
      unit="ha"
      figureLabel={d.areaInForce}
      part={sumOf(o.titles?.by_status, GRANTED, "count")}
      total={num(o.titles?.total)}
      partLabel={d.titlesInForce}
      data={statusData(o.titles?.by_status, d.titleStatus, c)}
    />
  );
  const areas = (
    <StatusBlock
      testID="status-aac"
      title={d.aacName}
      figure={short(sumOf(o.aac?.by_status, ["ouvert"], "possibility_m3"))}
      unit="m³"
      figureLabel={d.volumeOpen}
      part={sumOf(o.aac?.by_status, ["ouvert"], "count")}
      total={num(o.aac?.total)}
      partLabel={d.aacOpen}
      data={statusData(o.aac?.by_status, d.aacStatus, c)}
    />
  );
  return apart ? (
    <>
      <Card style={[s.section, s.apart]}>{titles}</Card>
      <Card style={[s.section, s.apart]}>{areas}</Card>
    </>
  ) : (
    <Section title={d.registry} testID="panel-registry">
      <View style={s.pair}>
        {titles}
        <View style={s.rule} />
        {areas}
      </View>
    </Section>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  section: { padding: th.space.lg, gap: th.space.md, borderRadius: th.radius.md },
  rows: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  register: { padding: 0, gap: 0, overflow: "hidden", borderRadius: th.radius.md },
  registerRow: { flexDirection: "row", alignItems: "stretch" },
  rate: { minWidth: 0 },
  rateHead: { backgroundColor: th.c.forestDeep, paddingHorizontal: th.space.lg, paddingVertical: th.space.md, gap: 2 },
  onBand: { color: th.c.onForest },
  gold: { color: th.c.goldBright },
  rateBody: { flexGrow: 1, padding: th.space.lg, gap: th.space.lg },
  rateValue: { minWidth: 44, textAlign: "right" },
  rateRow: { flexDirection: "row", alignItems: "center", gap: th.space.xl },
  method: { marginHorizontal: th.space.lg, paddingVertical: th.space.sm, borderTopWidth: 1, borderTopColor: th.c.line },
  row: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 38,
  },
  rowAbove: { borderTopWidth: 1, borderTopColor: th.c.line },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  apart: { flex: 4, minWidth: 0 },
  pair: { flexGrow: 1, justifyContent: "space-between", gap: th.space.md },
  block: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", minWidth: 0, justifyContent: "space-evenly", gap: th.space.sm },
  figures: { flexDirection: "row", gap: th.space.md },
  band: { flexDirection: "row", gap: 2, height: 10, borderRadius: 2, overflow: "hidden", backgroundColor: th.c.surface2 },
  statuses: { flexDirection: "row", flexWrap: "wrap" },
  status: { width: "50%", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 26, paddingRight: th.space.sm },
  shrink: { flexShrink: 1, minWidth: 0 },
  rule: { height: 1, backgroundColor: th.c.line },
  ruleTall: { width: 1, backgroundColor: th.c.line },
}));
