import React from "react";
import { useWindowDimensions, View } from "react-native";

import { DashboardOverview, StatusRollup } from "../../api/client";
import { BarList, ChartDatum, Donut, Gauge } from "../../design/charts";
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
    .map((key) => ({ label: labels[key], value: num(map?.[key]?.count), color: STATUS_TONE[key] ? c[STATUS_TONE[key]] : undefined }));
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

function Rows({ rows }: { rows: { label: string; value: string; color?: string }[] }) {
  const s = useStyles();
  return (
    <View style={s.rows}>
      {rows.map((row) => (
        <View key={row.label} style={s.row}>
          {row.color ? <View style={[s.swatch, { backgroundColor: row.color }]} /> : null}
          <Txt variant="small" numberOfLines={1} style={s.flex}>
            {row.label}
          </Txt>
          <Txt variant="small" bold numeric>
            {row.value}
          </Txt>
        </View>
      ))}
    </View>
  );
}

/** One rate and what it is made of: the arc and the list below share the same parts. */
function Rate({ title, base, data, testID, flex }: { title: string; base: (total: number) => string; data: ChartDatum[]; testID: string; flex?: number }) {
  return (
    <Section title={title} testID={testID} flex={flex}>
      <Gauge data={data} label={title} detail={base(data.reduce((sum, row) => sum + row.value, 0))} testID={`gauge-${testID}`} />
      <Rows rows={data.map((row) => ({ label: row.label, value: String(row.value), color: row.color }))} />
    </Section>
  );
}

export type PanelKey = "exploitation" | "registry" | "compliance" | "fiscal" | "social" | "carbon";

/** National indicators. Every figure is shown once: what the band and the alerts carry is not repeated here. */
export default function DashboardPanels({ overview: o, panels }: { overview: DashboardOverview; panels?: PanelKey[] }) {
  const s = useStyles();
  const { c } = useTheme();
  const desktop = useDesktop();
  const wide = useWindowDimensions().width >= 1240;
  const flex = desktop ? 1 : undefined;
  const show = (k: PanelKey) => !panels || panels.includes(k);

  const stage = (key: string) => num(o.harvest?.by_status?.[key]);
  const stages: ChartDatum[] = [
    { label: d.treeStatus.transforme, value: stage("transforme"), color: c.ok },
    { label: d.treeStatus.receptionne, value: stage("receptionne"), color: c.info },
    { label: d.treeStatus.transporte, value: stage("transporte"), color: c.gold },
    { label: d.treeStatus.abattu, value: stage("abattu"), color: c.muted },
  ];
  const settled = num(o.taxes?.settled);
  const late = num(o.taxes?.overdue);
  const dues = num(o.taxes?.dues_total);
  const species = o.harvest?.by_species ?? [];
  const schemes = o.certifications?.by_scheme ?? [];
  const carbon = o.carbon?.by_aac ?? [];

  const exploitation = show("exploitation") ? (
    <Rate title={d.transformation} base={d.ofFelled} data={stages} testID="panel-exploitation" flex={flex} />
  ) : null;
  const fiscal = show("fiscal") ? (
    <Rate
      title={d.recovery}
      base={d.ofDues}
      data={[
        { label: d.settled, value: settled, color: c.ok },
        { label: d.duesPending, value: Math.max(0, dues - settled - late), color: c.gold },
        { label: d.late, value: late, color: c.risk },
      ]}
      testID="panel-fiscal"
      flex={flex}
    />
  ) : null;
  const compliance = show("compliance") ? (
    <Rate title={d.docsValid} base={d.ofDocs} data={pieces(o, c)} testID="panel-compliance" flex={flex} />
  ) : null;

  const speciesPanel =
    show("exploitation") && species.length ? (
      <Section title={d.bySpecies} testID="panel-species" flex={wide ? 3 : undefined}>
        <BarList
          inline={desktop}
          showShare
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

  const registry = show("registry") ? (
    <Section title={d.registry} testID="panel-registry" flex={wide ? 2 : undefined}>
      <View style={[s.pair, desktop && !wide && s.pairRow]}>
        <View style={s.half}>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {d.titlesSurface(short(sumOf(o.titles?.by_status, GRANTED, "surface_ha")))}
          </Txt>
          <Donut size={116} thickness={16} data={statusData(o.titles?.by_status, d.titleStatus, c)} centerLabel={d.titlesShort} testID="donut-titles" />
        </View>
        <View style={s.half}>
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {d.aacPossibility(short(sumOf(o.aac?.by_status, ["ouvert"], "possibility_m3")))}
          </Txt>
          <Donut size={116} thickness={16} data={statusData(o.aac?.by_status, d.aacStatus, c)} centerLabel={d.aacShort} testID="donut-aac" />
        </View>
      </View>
    </Section>
  ) : null;

  const carbonPanel =
    show("carbon") && carbon.length ? (
      <Section title={d.carbonByAac} testID="panel-carbon" flex={flex}>
        <BarList
          inline={wide}
          limit={4}
          data={carbon.map((r) => ({ label: r.aac_label, value: num(r.co2e_kg), text: `${short(num(r.co2e_kg) / 1000)} t` }))}
          formatValue={(v) => `${short(v / 1000)} t`}
          testID="chart-carbon"
        />
      </Section>
    ) : null;
  const certs =
    show("compliance") && schemes.length ? (
      <Section title={d.certs} testID="panel-certs" flex={flex}>
        <BarList
          inline={wide}
          limit={4}
          data={schemes.map((r) => ({
            label: r.scheme,
            value: num(r.count),
            text: num(r.surface_ha) > 0 ? `${r.count} · ${short(num(r.surface_ha))} ha` : String(r.count),
          }))}
          testID="bars-schemes"
        />
      </Section>
    ) : null;
  const social = show("social") ? (
    <Section title={d.social} testID="panel-social" flex={flex}>
      <Rows
        rows={[
          { label: d.agreementsActive, value: d.outOf(num(o.community?.active), num(o.community?.agreements)) },
          { label: d.contribution, value: `${short(num(o.community?.contribution_fcfa))} FCFA` },
          { label: d.fdl, value: `${dec(num(o.community?.avg_fdl_rate), 0)} FCFA/m³` },
          { label: d.annualVolume, value: `${short(num(o.community?.annual_volume_m3))} m³` },
        ]}
      />
    </Section>
  ) : null;

  return (
    <View style={s.stack} testID="ministry-details">
      {exploitation || fiscal || compliance ? (
        <View style={desktop ? s.columns : s.stack}>
          {exploitation}
          {fiscal}
          {compliance}
        </View>
      ) : null}
      {speciesPanel || registry ? (
        <View style={wide ? s.columns : s.stack}>
          {speciesPanel}
          {registry}
        </View>
      ) : null}
      {carbonPanel || certs || social ? (
        <View style={desktop ? s.columns : s.stack}>
          {carbonPanel}
          {certs}
          {social}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: th.space.lg },
  columns: { flexDirection: "row", alignItems: "stretch", gap: th.space.lg },
  section: { padding: th.space.lg, gap: th.space.md, borderRadius: th.radius.md },
  rows: { flexGrow: 1 },
  row: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 38,
    borderTopWidth: 1,
    borderTopColor: th.c.line,
  },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  pair: { flexGrow: 1, justifyContent: "space-around", gap: th.space.lg },
  pairRow: { flexDirection: "row" },
  half: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: th.space.sm },
}));
