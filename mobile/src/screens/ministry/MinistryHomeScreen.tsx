import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileDown,
  FileText,
} from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";

import {
  AdminInbox,
  dashboardOverview,
  DashboardOverview,
  getAdminInbox,
  getProvinces,
  InboxQueueKey,
  MonthActivity,
  ProvinceSummary,
  RegistryStatus,
} from "../../api/client";
import { short } from "../../design/format";
import { useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportDashboardPdf, sharePdf } from "../../pdf";
import { haptic } from "../../utils/haptics";
import { GRANTED, RatesPanel, RegistryPanel, SpeciesPanel, sumOf } from "./DashboardPanels";
import { HomeActivity, HomePath } from "./HomeWood";
import { CONTENT_MAX_WIDTH } from "../../web/DesktopFrame";
import ProvinceMap from "./ProvinceMap";
import { QUEUE_ICON } from "./queueIcons";
import SectionHead, { BAND_LIGHT, BAND_RULE } from "./SectionHead";
import { daysSince, DECIDABLE, DomainFilter, DomainKey, pendingFiles, QUEUE_DOMAIN } from "./shared";

const t = fr.ministry;

type PageKey = keyof typeof t.homePages;

/** Phone pages of the Accueil: one theme per page instead of one endless scroll. */
const PAGES: PageKey[] = ["overview", "wood", "state", "territory"];

type Period = "month" | "year" | "all";
const PERIODS: Period[] = ["month", "year", "all"];

interface Props {
  firstName?: string | null;
  onOpenInbox: (type?: InboxQueueKey, soon?: boolean) => void;
  onOpenOrgs: (province?: string) => void;
  onOpenDomain: (key: DomainKey, filter?: DomainFilter) => void;
  now?: Date;
}

type AlertKind = AdminInbox["alerts"][number]["kind"];

/** The points watched on the Accueil, always in this order; each opens the very files it counts. */
const ALERTS: { kind: AlertKind; domain?: DomainKey; filter?: DomainFilter }[] = [
  { kind: "anomalies_hard", domain: "anomalies", filter: { anomalies: { severity: "hard", review: "ouverte" } } },
  { kind: "documents_expired", domain: "documents", filter: { documents: { scope: null, state: "expire" } } },
  { kind: "taxes_overdue", domain: "fiscal", filter: { dues: "en_retard" } },
  { kind: "statements_overdue", domain: "anomalies", filter: { anomalies: { type: "etat_annuel_non_transmis" } } },
  { kind: "aac_open_too_long", domain: "anomalies", filter: { anomalies: { type: "aac_ouverture_depassee" } } },
  { kind: "answers_due" },
];

type Hover = { pressed: boolean; hovered?: boolean };

function longDate(value: string | undefined, now?: Date): string {
  const date = value ? new Date(value) : (now ?? new Date());
  return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

interface KpiProps {
  value: string;
  unit?: string;
  label: string;
  hint?: string;
  /** Place in the two-by-two grid of the desktop. */
  right?: boolean;
  lower?: boolean;
  testID?: string;
}

function Kpi({ value, unit, label, hint, right, lower, testID }: KpiProps) {
  const s = useStyles();
  const desktop = useDesktop();
  return (
    <View style={[s.kpi, desktop ? s.kpiCell : s.kpiHalf, desktop && right && s.kpiRight, desktop && lower && s.kpiLower]} testID={testID}>
      <Txt variant="title" numeric style={[s.onBand, desktop && s.kpiFigure]}>
        {value}
        {unit ? <Txt variant="small" bold style={s.onBandMuted}>{` ${unit}`}</Txt> : null}
      </Txt>
      <Txt variant="small" bold numberOfLines={1} style={s.onBand}>
        {label}
      </Txt>
      {hint ? (
        <Txt variant="caption" style={s.onBandMuted}>
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

/** Ministry entry screen: national situation, what waits for a decision, alerts, key figures, provinces. */
export default function MinistryHomeScreen({ firstName, onOpenInbox, onOpenOrgs, onOpenDomain, now }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const desktop = useDesktop();
  useDesktopBleed();
  const [inbox, setInbox] = useState<AdminInbox | null>(null);
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [provinces, setProvinces] = useState<ProvinceSummary[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [period, setPeriod] = useState<Period>("year");
  const [allProvinces, setAllProvinces] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [reportFailed, setReportFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    const [a, b, c] = await Promise.allSettled([getAdminInbox(), dashboardOverview(), getProvinces()]);
    if (a.status === "fulfilled") setInbox(a.value);
    if (b.status === "fulfilled") setOverview(b.value);
    if (c.status === "fulfilled") setProvinces(c.value);
    setError(a.status === "rejected" && b.status === "rejected");
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const files = inbox ? pendingFiles(inbox) : 0;
  const queues = (inbox?.queues ?? []).filter((q) => (DECIDABLE.includes(q.key) ? desktop || q.count > 0 : q.key === "orphans" && q.count > 0));
  const openAnomalies = inbox?.queues.find((q) => q.key === "anomalies")?.count ?? 0;
  const hoverStyle = (state: Hover) => [desktop && state.hovered && s.rowHover, state.pressed && s.pressed];

  const refresh = <RefreshControl refreshing={loading && !!inbox} onRefresh={() => void load()} />;

  const intro = (
    <View style={s.intro}>
      <View style={s.republic}>
        <Txt variant="small" bold style={s.goldText}>
          {t.republic}
        </Txt>
        <Txt variant="caption" style={s.onBandMuted}>
          {t.motto}
        </Txt>
      </View>
      <Txt variant="hero" style={[s.onBand, desktop ? s.titleWide : s.titlePhone]} accessibilityRole="header">
        {t.situation}
      </Txt>
      <View style={[s.greeting, desktop && s.greetingWide]}>
        <Txt bold style={s.onBand} testID="ministry-greeting">
          {firstName ? t.greeting(firstName) : t.greetingNoName}
        </Txt>
        {desktop ? <View style={s.greetingRule} /> : null}
        <Txt style={s.onBandMuted}>{longDate(overview?.generated_at, now)}</Txt>
      </View>
    </View>
  );

  const exportReport = async () => {
    if (exporting) return;
    haptic("tap");
    setExporting(true);
    setReportFailed(false);
    try {
      await sharePdf(await exportDashboardPdf());
    } catch (err) {
      console.error("dashboard export failed", err);
      setReportFailed(true);
    } finally {
      setExporting(false);
    }
  };
  const reportError = reportFailed ? (
    <Txt variant="small" tone="risk" testID="ministry-report-error">
      {t.reportError}
    </Txt>
  ) : null;

  const briefing = inbox ? (
    <View style={[s.brief, desktop && s.briefWide]} testID="ministry-summary">
      <View style={[s.briefCount, desktop && s.flex]}>
        <Txt variant="hero" numeric style={[s.onBand, s.briefFigure]}>
          {String(files)}
        </Txt>
        <Txt numberOfLines={1} style={[s.onBand, s.flex]}>
          {t.briefing(files)}
        </Txt>
      </View>
      <Button variant="gold" compact label={t.openFiles} onPress={() => onOpenInbox()} testID="ministry-open-files" />
    </View>
  ) : loading ? (
    <ActivityIndicator color={theme.c.goldBright} style={s.spinner} />
  ) : null;

  const months = overview?.activity;
  const current = months?.[months.length - 1]?.month;
  const inPeriod = (months ?? []).filter((m) => (period === "month" ? m.month === current : m.month.slice(0, 4) === current?.slice(0, 4)));
  /** A figure of the chosen period; the totals of the register for « depuis le début ». */
  const over = (key: Exclude<keyof MonthActivity, "month">, total: number | null | undefined) =>
    period === "all" || !months ? total : inPeriod.reduce((sum, m) => sum + m[key], 0);
  const figure = (value: number | null | undefined) => (overview ? short(value ?? 0) : "–");
  const hint = (count: number | null | undefined, say: (n: number) => string) => (overview && count != null ? say(count) : undefined);
  const periods = months ? (
    <View style={s.periods} accessibilityRole="tablist" accessibilityLabel={t.period.label} testID="home-period">
      {PERIODS.map((key) => {
        const on = key === period;
        return (
          <Pressable
            key={key}
            testID={`home-period-${key}`}
            onPress={() => {
              haptic("select");
              setPeriod(key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={(state) => [s.period, (state as Hover).hovered && s.periodHover, on && s.periodOn]}
          >
            <Txt variant="small" bold={on} numberOfLines={1} style={on ? s.periodTextOn : s.onBandMuted}>
              {t.period[key]}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  ) : null;
  const kpis = (
    <View style={s.figures}>
      {periods}
      <View style={desktop ? s.kpiGrid : s.strip} testID={overview ? "ministry-kpis" : "ministry-kpis-loading"}>
        <Kpi
          testID="kpi-volume"
          value={figure(over("felled_m3", overview?.harvest?.estimated_volume_m3))}
          unit="m³"
          label={t.kpiVolume}
          hint={hint(over("felled", overview?.harvest?.stems_felled), t.kpiVolumeHint)}
        />
        <Kpi
          right
          testID="kpi-moved"
          value={figure(over("moved_m3", overview?.transport?.volume_m3))}
          unit="m³"
          label={t.kpiMoved}
          hint={hint(over("moved", overview?.transport?.documents), t.kpiMovedHint)}
        />
        <Kpi
          lower
          testID="kpi-revenue"
          value={figure(over("receipts_fcfa", overview?.taxes?.receipts_amount_fcfa))}
          unit="FCFA"
          label={t.kpiRevenue}
          hint={hint(over("receipts", overview?.taxes?.receipts), t.kpiRevenueHint)}
        />
        <Kpi
          right
          lower
          testID="kpi-carbon"
          value={figure((over("co2e_kg", overview?.carbon?.co2e_kg) ?? 0) / 1000)}
          unit="t"
          label={t.kpiCarbon}
          hint={hint(over("scans", overview?.carbon?.scans), t.kpiCarbonHint)}
        />
      </View>
    </View>
  );

  const placed = provinces.reduce((sum, p) => sum + (p.surface_ha || 0), 0);
  const unplaced = overview?.titles?.by_status ? Math.max(0, sumOf(overview.titles.by_status, GRANTED, "surface_ha") - placed) : 0;

  const failure = error ? (
    <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
  ) : null;

  const openQueue = (key: InboxQueueKey) => {
    haptic("tap");
    if (key === "orphans") onOpenDomain(QUEUE_DOMAIN[key]);
    else onOpenInbox(key);
  };

  const queuesCard = inbox ? (
    <View style={[s.block, wide && s.colMain]}>
      {desktop ? null : <SectionHead title={t.queuesTitle} action={t.allTypes} onAction={() => onOpenInbox()} />}
      <Card style={s.register}>
        {desktop ? (
          <View style={s.colHead}>
            <Txt variant="caption" bold numberOfLines={1} style={[s.onBand, s.flex]}>
              {t.queueCols.file}
            </Txt>
            <Txt variant="caption" bold numberOfLines={1} style={[s.onBand, s.authorityCol]}>
              {t.queueCols.authority}
            </Txt>
            <Txt variant="caption" bold numberOfLines={1} style={[s.onBand, s.ageCol]}>
              {t.queueCols.oldest}
            </Txt>
            <Txt variant="caption" bold numberOfLines={1} style={[s.onBand, s.countCol]}>
              {t.queueCols.count}
            </Txt>
          </View>
        ) : null}
        {queues.length === 0 ? (
          <Txt tone="muted" style={s.emptyRow}>
            {t.nothingToDecide}
          </Txt>
        ) : null}
        {queues.map((q, i) => {
          const days = q.count > 0 ? daysSince(q.oldest_at, now) : null;
          const signal = days == null || days < 3 ? theme.c.ok : days >= 7 ? theme.c.risk : theme.c.gold;
          const Icon = QUEUE_ICON[q.key] ?? FileText;
          const name = t.queueNames[q.key] ?? q.label;
          const wait = q.count === 0 ? t.upToDate : days != null ? t.waitDays(days) : "–";
          return (
            <Pressable
              key={q.key}
              testID={`queue-${q.key}`}
              onPress={() => openQueue(q.key)}
              accessibilityRole="button"
              accessibilityLabel={`${name}, ${q.authority}, ${wait}, ${q.count}`}
              style={(state) => [s.row, i > 0 && s.rowRule, ...hoverStyle(state)]}
            >
              <Icon size={18} color={q.count > 0 ? theme.c.olive : theme.c.muted} strokeWidth={1.8} />
              {desktop ? (
                <>
                  <Txt variant="small" bold numberOfLines={1} style={s.flex}>
                    {name}
                  </Txt>
                  <Txt variant="caption" tone="muted" numberOfLines={1} style={s.authorityCol}>
                    {q.authority}
                  </Txt>
                  <View style={[s.ageCol, s.age]}>
                    <View style={[s.level, { backgroundColor: signal }]} />
                    <Txt variant="caption" numberOfLines={1}>
                      {wait}
                    </Txt>
                  </View>
                </>
              ) : (
                <View style={s.flex}>
                  <Txt variant="small" bold numberOfLines={1}>
                    {name}
                  </Txt>
                  <View style={s.age}>
                    <View style={[s.level, { backgroundColor: signal }]} />
                    <Txt variant="caption" tone="muted" numberOfLines={1} style={s.flex}>
                      {`${wait} · ${q.authority}`}
                    </Txt>
                  </View>
                </View>
              )}
              <Txt variant="heading" numeric tone={q.count > 0 ? "ink" : "muted"} style={s.countCol}>
                {String(q.count)}
              </Txt>
            </Pressable>
          );
        })}
      </Card>
    </View>
  ) : null;

  const watched = ALERTS.map((a) => ({ ...a, alert: inbox?.alerts.find((x) => x.kind === a.kind) })).filter((a) => desktop || a.alert);
  const alertsCard =
    inbox && watched.length ? (
      <View style={[s.block, wide && s.colSide]} testID="ministry-alerts">
        {desktop ? null : <SectionHead title={t.watchTitle} />}
        <Card style={s.register}>
          {desktop ? (
            <View style={s.colHead}>
              <Txt variant="caption" bold numberOfLines={1} style={[s.onBand, s.flex]}>
                {t.watchTitle}
              </Txt>
            </View>
          ) : null}
          {watched.map(({ kind, domain, filter, alert }, i) => {
            const count = alert?.count ?? 0;
            const item = t.alertItems[kind];
            const detail =
              count === 0
                ? t.alertNone
                : kind === "taxes_overdue"
                  ? t.toRecover(short(alert?.amount_fcfa ?? 0))
                  : kind === "anomalies_hard" && openAnomalies > 0
                    ? t.alertOfOpen(openAnomalies)
                    : item.detail;
            const tone = count === 0 ? "muted" : alert?.level === "risk" ? "risk" : "ink";
            return (
              <Pressable
                key={kind}
                testID={`alert-${kind}`}
                onPress={() => (domain ? onOpenDomain(domain, filter) : onOpenInbox(undefined, true))}
                accessibilityRole="button"
                accessibilityLabel={`${count} ${item.title}, ${detail}`}
                style={(state) => [s.row, i > 0 && s.rowRule, ...hoverStyle(state)]}
              >
                <Txt variant="title" numeric tone={tone} style={s.alertCount}>
                  {String(count)}
                </Txt>
                <View style={s.flex}>
                  <Txt variant="small" bold numberOfLines={1}>
                    {item.title}
                  </Txt>
                  <Txt variant="caption" tone="muted" numberOfLines={1}>
                    {detail}
                  </Txt>
                </View>
                <ChevronRight size={16} color={theme.c.muted} />
              </Pressable>
            );
          })}
        </Card>
      </View>
    ) : null;

  const cell = (value: number, text = String(value)) => ({ text: value > 0 ? text : "–", tone: value > 0 ? ("ink" as const) : ("muted" as const) });
  const provinceCells = (p: ProvinceSummary) => [
    { key: "organisations", style: s.orgCol, ...cell(p.organisations) },
    ...(desktop
      ? [
          { key: "titles", style: s.smallCol, ...cell(p.titles) },
          { key: "aac", style: s.smallCol, ...cell(p.aac ?? 0) },
        ]
      : []),
    { key: "surface", style: s.surfaceCol, ...cell(p.surface_ha || 0, t.hectares(short(p.surface_ha || 0))) },
  ];
  const busy = provinces.filter((p) => p.organisations > 0 || p.titles > 0 || (p.aac ?? 0) > 0);
  const quiet = provinces.length - busy.length;
  const provincesCard = provinces.length ? (
    <View style={[s.block, wide && s.colProvinces]} testID="ministry-provinces">
      {desktop ? null : <SectionHead title={t.provincesTitle} action={t.seeOrgs} onAction={() => onOpenOrgs()} />}
      <Card style={s.register}>
        <View style={s.colHead}>
          <Txt variant="caption" bold numberOfLines={1} style={[s.onBand, s.flex]}>
            {t.provinceCols.name}
          </Txt>
          {provinceCells(provinces[0]).map((c) => (
            <Txt key={c.key} variant="caption" bold numberOfLines={1} style={[s.onBand, c.style]}>
              {t.provinceCols[c.key as keyof typeof t.provinceCols]}
            </Txt>
          ))}
        </View>
        {(allProvinces ? [...busy, ...provinces.filter((p) => !busy.includes(p))] : busy).map((p, i) => (
          <Pressable
            key={p.code}
            testID={`province-${p.code}`}
            onPress={() => {
              haptic("tap");
              onOpenOrgs(p.code);
            }}
            onHoverIn={() => setFocus(p.code)}
            onHoverOut={() => setFocus(null)}
            accessibilityRole="button"
            style={(state) => [s.row, i > 0 && s.rowRule, ...hoverStyle(state)]}
          >
            <Txt variant="small" bold={p.organisations > 0} tone={p.organisations > 0 ? "ink" : "muted"} numberOfLines={1} style={s.flex}>
              {p.name}
            </Txt>
            {provinceCells(p).map((c) => (
              <Txt key={c.key} variant="small" numeric tone={c.tone} style={c.style}>
                {c.text}
              </Txt>
            ))}
          </Pressable>
        ))}
        {quiet ? (
          <Pressable
            testID="provinces-quiet"
            onPress={() => {
              haptic("select");
              setAllProvinces((v) => !v);
            }}
            accessibilityRole="button"
            accessibilityState={{ expanded: allProvinces }}
            style={(state) => [s.row, s.quiet, busy.length > 0 && s.rowRule, ...hoverStyle(state)]}
          >
            <Txt variant="small" tone="muted" numberOfLines={1} style={s.flex}>
              {t.quietProvinces(quiet)}
            </Txt>
            <Txt variant="small" bold tone="olive">
              {allProvinces ? t.quietHide : t.quietShow}
            </Txt>
            {allProvinces ? <ChevronUp size={16} color={theme.c.olive} /> : <ChevronDown size={16} color={theme.c.olive} />}
          </Pressable>
        ) : null}
      </Card>
    </View>
  ) : null;

  const openStage = (stage?: RegistryStatus) => onOpenDomain("tracabilite", stage ? { stage } : undefined);
  const wood = overview ? (
    <>
      <HomePath overview={overview} onOpen={openStage} />
      <View style={desktop ? s.woodRow : s.stack}>
        {months ? (
          <View style={desktop ? s.woodMain : null}>
            <HomeActivity months={months} />
          </View>
        ) : null}
        <SpeciesPanel overview={overview} />
      </View>
    </>
  ) : null;

  if (desktop) {
    const mapHeight = wide ? 480 : 360;
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.page} refreshControl={refresh} testID="ministry-home">
        <View style={[s.band, BAND_LIGHT]}>
          <View style={s.bandInner}>
            <View style={s.bandTop}>
              <View style={[s.bandText, wide && s.bandTextWide]}>
                {intro}
                {briefing}
                {kpis}
              </View>
              <View style={s.bandMap}>
                <ProvinceMap provinces={provinces} unplacedHa={unplaced} focus={focus} onFocus={setFocus} onOpen={onOpenOrgs} height={mapHeight} floating={wide} />
              </View>
            </View>
          </View>
        </View>
        <View style={BAND_RULE} />
        <View style={s.body}>
          {failure}
          {inbox ? (
            <View style={s.block}>
              <SectionHead title={t.todoTitle} action={t.allTypes} onAction={() => onOpenInbox()} />
              <View style={wide ? s.twoCol : s.stack}>
                {queuesCard}
                {alertsCard}
              </View>
            </View>
          ) : null}
          {wood ? (
            <View style={s.block}>
              <SectionHead title={t.woodTitle} action={t.register} onAction={() => openStage()} />
              {wood}
            </View>
          ) : null}
          {overview ? (
            <View style={s.block}>
              <SectionHead
                title={t.stateTitle}
                action={exporting ? t.reportBusy : t.report}
                onAction={() => void exportReport()}
                testID="ministry-report"
              />
              {reportError}
              <RatesPanel overview={overview} />
              <View style={wide ? s.woodRow : s.stack}>
                {provincesCard}
                {wide ? (
                  <RegistryPanel overview={overview} apart />
                ) : (
                  <View style={s.woodRow}>
                    <RegistryPanel overview={overview} apart />
                  </View>
                )}
              </View>
            </View>
          ) : (
            provincesCard
          )}
        </View>
      </ScrollView>
    );
  }

  const pageBody = (key: PageKey) => {
    if (key === "overview") {
      return (
        <>
          <View style={s.bandCard}>
            {intro}
            {briefing}
            {kpis}
          </View>
          {failure}
          {alertsCard}
          {queuesCard}
          <Pressable
            testID="ministry-report"
            onPress={() => void exportReport()}
            accessibilityRole="button"
            style={({ pressed }) => [s.statsRow, pressed && s.pressed]}
          >
            <FileDown size={20} color={theme.c.olive} />
            <View style={s.flex}>
              <Txt bold>{exporting ? t.reportBusy : t.report}</Txt>
              <Txt variant="caption" tone="muted">
                {t.reportHint}
              </Txt>
            </View>
            <ChevronRight size={18} color={theme.c.muted} />
          </Pressable>
          {reportError}
        </>
      );
    }
    if (key === "territory") {
      return (
        <>
          {provinces.length ? (
            <View style={s.bandCard}>
              <ProvinceMap provinces={provinces} unplacedHa={unplaced} height={280} />
            </View>
          ) : null}
          {provincesCard}
          {overview ? <RegistryPanel overview={overview} /> : null}
        </>
      );
    }
    if (!overview) return failure ?? <ActivityIndicator color={theme.c.olive} />;
    return key === "wood" ? wood : <RatesPanel overview={overview} />;
  };

  return (
    <View style={s.screen} testID="ministry-home">
      <HomePager pages={PAGES} renderPage={pageBody} refresh={refresh} />
    </View>
  );
}

/**
 * Phone layout of the Accueil: a tab strip pinned at the top and the pages
 * side by side; a swipe or a tap on a tab moves between them, with a short
 * vibration. Each page scrolls on its own and keeps its position.
 */
function HomePager({
  pages,
  renderPage,
  refresh,
}: {
  pages: PageKey[];
  renderPage: (key: PageKey) => React.ReactNode;
  refresh: React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
}) {
  const s = useStyles();
  const { width: screenWidth } = useWindowDimensions();
  const [width, setWidth] = useState(screenWidth);
  const [index, setIndex] = useState(0);
  const pager = useRef<ScrollView>(null);
  const strip = useRef<ScrollView>(null);
  const tabX = useRef<number[]>([]);

  const reveal = (i: number) => {
    const x = tabX.current[i];
    if (x != null) strip.current?.scrollTo({ x: Math.max(0, x - 24), animated: true });
  };

  const go = (i: number) => {
    if (i === index) return;
    haptic("select");
    setIndex(i);
    reveal(i);
    pager.current?.scrollTo({ x: i * width, animated: true });
  };

  const onSettle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index && i >= 0 && i < pages.length) {
      haptic("select");
      setIndex(i);
      reveal(i);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w && w !== width) {
      setWidth(w);
      pager.current?.scrollTo({ x: index * w, animated: false });
    }
  };

  return (
    <View style={s.screen} onLayout={onLayout}>
      <View style={s.tabsBar}>
        <ScrollView
          ref={strip}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.tabs}
          accessibilityRole="tablist"
          testID="home-tabs"
        >
          {pages.map((key, i) => (
            <Pressable
              key={key}
              testID={`home-tab-${key}`}
              onPress={() => go(i)}
              onLayout={(e) => {
                tabX.current[i] = e.nativeEvent.layout.x;
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === index }}
              style={[s.tab, i === index && s.tabOn]}
            >
              <Txt variant="small" bold={i === index} style={i === index ? s.tabTextOn : s.tabText}>
                {t.homePages[key]}
              </Txt>
            </Pressable>
          ))}
        </ScrollView>
        <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {pages.map((key, i) => (
            <View key={key} style={[s.dot, i === index && s.dotOn]} />
          ))}
        </View>
      </View>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onSettle}
        scrollEventThrottle={16}
        style={s.flex}
        testID="home-pager"
      >
        {pages.map((key) => (
          <ScrollView
            key={key}
            style={{ width }}
            contentContainerStyle={s.content}
            refreshControl={refresh}
            nestedScrollEnabled
            testID={`home-page-${key}`}
          >
            {renderPage(key)}
          </ScrollView>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  page: { paddingBottom: 56 },
  flex: { flex: 1, minWidth: 0 },
  onBand: { color: th.c.onForest },
  onBandMuted: { color: th.c.onForestMuted },
  goldText: { color: th.c.goldBright },
  band: { backgroundColor: th.c.forestDeep },
  bandInner: { width: "100%", maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl, alignSelf: "center", paddingHorizontal: th.space.xl },
  bandTop: { flexDirection: "row", alignItems: "center", gap: th.space.lg },
  bandText: { width: 410, gap: th.space.lg, paddingVertical: th.space.lg, zIndex: 1 },
  bandTextWide: { width: 460 },
  bandMap: { flex: 1, minWidth: 0, paddingVertical: th.space.md },
  bandCard: {
    backgroundColor: th.c.forestDeep,
    borderRadius: th.radius.md,
    padding: th.space.lg,
    gap: th.space.lg,
    overflow: "hidden",
  },
  intro: { gap: th.space.xs },
  republic: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: th.space.md },
  titlePhone: { fontSize: 26, lineHeight: 32 },
  titleWide: { fontSize: 34, lineHeight: 40 },
  greeting: { gap: 2 },
  greetingWide: { flexDirection: "row", alignItems: "center", gap: th.space.md },
  greetingRule: { width: 1, height: 14, backgroundColor: th.c.goldBright },
  brief: {
    gap: th.space.md,
    padding: th.space.lg,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    borderRadius: th.radius.md,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  briefWide: { flexDirection: "row", alignItems: "center", paddingVertical: th.space.md },
  briefCount: { flexDirection: "row", alignItems: "center", gap: th.space.md, minWidth: 0 },
  briefFigure: { fontSize: 44, lineHeight: 50 },
  spinner: { alignSelf: "flex-start", marginTop: th.space.md },
  strip: { flexDirection: "row", flexWrap: "wrap", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.18)" },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    borderRadius: th.radius.md,
    overflow: "hidden",
  },
  figures: { gap: th.space.sm },
  periods: { flexDirection: "row", gap: 2, alignSelf: "flex-start", maxWidth: "100%", padding: 3, borderRadius: th.radius.md, backgroundColor: "rgba(255,255,255,0.08)" },
  period: { minHeight: 34, justifyContent: "center", paddingHorizontal: th.space.md, borderRadius: th.radius.sm + 1 },
  periodHover: { backgroundColor: "rgba(255,255,255,0.08)" },
  periodOn: { backgroundColor: th.c.goldBright },
  periodTextOn: { color: "#12301C" },
  kpi: { gap: 2 },
  kpiHalf: { width: "50%", paddingTop: th.space.md, paddingRight: th.space.sm },
  kpiCell: {
    width: "50%",
    paddingVertical: th.space.md,
    paddingHorizontal: th.space.lg,
    borderColor: "rgba(255,255,255,0.18)",
  },
  kpiRight: { borderLeftWidth: 1 },
  kpiLower: { borderTopWidth: 1 },
  kpiFigure: { fontSize: 28, lineHeight: 32 },
  body: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
    paddingHorizontal: th.space.xl,
    paddingTop: th.space.xl,
    gap: th.space.xxl,
  },
  twoCol: { flexDirection: "row", gap: th.space.xl, alignItems: "stretch" },
  stack: { gap: th.space.lg },
  woodRow: { flexDirection: "row", gap: th.space.lg, alignItems: "stretch" },
  woodMain: { flex: 3, minWidth: 0 },
  quiet: { flexGrow: 0 },
  colMain: { flex: 29, minWidth: 0 },
  colProvinces: { flex: 5, minWidth: 0 },
  colSide: { flex: 20, minWidth: 0 },
  block: { gap: th.space.md },
  register: {
    flexGrow: 1,
    padding: 0,
    gap: 0,
    borderRadius: th.radius.md,
    overflow: "hidden",
    shadowColor: th.c.shadow,
    shadowOpacity: th.scheme === "dark" ? 0.3 : 0.07,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
  },
  colHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    minHeight: 38,
    paddingHorizontal: th.space.lg,
    backgroundColor: th.c.forestDeep,
  },
  authorityCol: { width: 168 },
  ageCol: { width: 84 },
  age: { flexDirection: "row", alignItems: "center", gap: 6 },
  countCol: { width: 56, textAlign: "right" },
  orgCol: { width: 82, textAlign: "right" },
  smallCol: { width: 38, textAlign: "right" },
  surfaceCol: { width: 72, textAlign: "right" },
  alertCount: { width: 36, textAlign: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    flexGrow: 1,
    minHeight: 42,
    paddingHorizontal: th.space.lg,
    paddingVertical: 6,
  },
  rowRule: { borderTopWidth: 1, borderTopColor: th.c.line },
  rowHover: { backgroundColor: th.c.surface2 },
  emptyRow: { padding: th.space.lg },
  level: { width: 8, height: 8, borderRadius: 4 },
  pressed: { opacity: 0.7 },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    backgroundColor: th.c.surface,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.lg,
  },
  tabsBar: { backgroundColor: th.c.bg, borderBottomWidth: 1, borderBottomColor: th.c.line, paddingTop: th.space.sm, gap: 6 },
  tabs: { paddingHorizontal: th.space.lg, gap: th.space.sm },
  tab: {
    minHeight: 40,
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.pill,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  tabOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  tabText: { color: th.c.muted },
  tabTextOn: { color: th.c.onOlive },
  dots: { flexDirection: "row", justifyContent: "center", gap: 5, paddingBottom: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: th.c.line },
  dotOn: { width: 18, backgroundColor: th.c.gold },
}));
