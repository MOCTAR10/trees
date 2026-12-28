import { ChevronRight, FileText } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";

import { getInboxItems, getProvinces, InboxItem, InboxQueueKey, ProvinceSummary } from "../../api/client";
import { frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import FilterPanel, { ActiveChoice, ActiveFilters, activeFilters } from "./FilterPanel";
import { BandCells, ChipStrip, FilterStrip, Option, STRIP_HEIGHT, toggle } from "./filters";
import { QUEUE_ICON } from "./queueIcons";
import SectionHead from "./SectionHead";
import { daysSince, DECIDABLE, DomainKey, QUEUE_DOMAIN } from "./shared";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold } from "./StickyBand";

const t = fr.ministry;

type Wait = "late" | "soon" | "recent";
const WAITS: Wait[] = ["late", "soon", "recent"];

function waitOf(days: number | null): Wait {
  return days == null || days < 3 ? "recent" : days >= 7 ? "late" : "soon";
}

interface Props {
  initialType?: InboxQueueKey | null;
  /** Only the files whose legal answer is due soon. */
  initialSoon?: boolean;
  onOpenDomain: (key: DomainKey) => void;
  onOpenItem?: (type: InboxQueueKey, id: number) => void;
  now?: Date;
}

/** Every file waiting for a Ministry decision, filterable by waiting time, type and province. */
export default function InboxScreen({ initialType, initialSoon = false, onOpenDomain, onOpenItem, now }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  const wide = width >= 1240;
  useDesktopBleed();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [provinces, setProvinces] = useState<ProvinceSummary[]>([]);
  const [type, setType] = useState<InboxQueueKey | null>(initialType ?? null);
  const [picked, setPicked] = useState<string[]>([]);
  const [wait, setWait] = useState<Wait | null>(null);
  const [soon, setSoon] = useState(initialSoon);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    setType(initialType ?? null);
    setSoon(initialSoon);
  }, [initialType, initialSoon]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [rows, provs] = await Promise.all([getInboxItems(), getProvinces().catch(() => [])]);
      setItems(rows);
      setProvinces(provs);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(
    () =>
      items
        .filter((item) => !soon || item.answer_soon)
        .map((item) => ({ item, days: daysSince(item.created_at, now) }))
        .sort((a, b) => (b.days ?? -1) - (a.days ?? -1)),
    [items, now, soon],
  );
  type Row = (typeof rows)[number];
  const isType = (r: Row) => !type || r.item.type === type;
  const isProvince = (r: Row) => !picked.length || (r.item.province_code != null && picked.includes(r.item.province_code));
  const isWait = (r: Row) => !wait || waitOf(r.days) === wait;
  const shown = rows.filter((r) => isType(r) && isProvince(r) && isWait(r));
  const forType = rows.filter((r) => isProvince(r) && isWait(r));
  const forProvince = rows.filter((r) => isType(r) && isWait(r));
  const forWait = rows.filter((r) => isType(r) && isProvince(r));

  const ready = items.length > 0 || (!loading && !error);
  const filtered = !!(type || picked.length || wait || soon);
  const typeName = (key: InboxQueueKey) => t.types[key] ?? key;
  const open = ({ item }: Row) =>
    onOpenItem && DECIDABLE.includes(item.type) ? onOpenItem(item.type, item.id) : onOpenDomain(QUEUE_DOMAIN[item.type]);
  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: { type?: InboxQueueKey | null; picked?: string[]; wait?: Wait | null }) => () => {
    haptic("select");
    const kept = { type, picked, wait, ...next };
    setType(kept.type);
    setPicked(kept.picked);
    setWait(kept.wait);
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };

  const present = new Set(items.map((i) => i.type));
  const others = [...present].filter((k) => !DECIDABLE.includes(k));
  const typeKeys = [...DECIDABLE, ...others].filter((k) => desktop || present.has(k) || k === type);
  const typeOptions: Option[] = [
    { key: "all", testID: "inbox-type-all", label: t.allTypes, count: forType.length, on: !type, onPress: pick({ type: null }) },
    ...typeKeys.map((k) => ({
      key: k,
      testID: `inbox-type-${k}`,
      label: typeName(k),
      count: forType.filter((r) => r.item.type === k).length,
      on: type === k,
      onPress: pick({ type: type === k ? null : k }),
    })),
  ];
  const provinceOptions: Option[] = [
    { key: "all", testID: "inbox-province-all", label: desktop ? t.inbox.everywhere : t.allProvinces, count: forProvince.length, on: !picked.length, onPress: pick({ picked: [] }) },
    ...provinces
      .filter((p) => desktop || picked.includes(p.code) || items.some((i) => i.province_code === p.code))
      .map((p) => ({
        key: p.code,
        testID: `inbox-province-${p.code}`,
        label: p.name,
        count: forProvince.filter((r) => r.item.province_code === p.code).length,
        on: picked.includes(p.code),
        onPress: pick({ picked: toggle(picked, p.code) }),
      })),
  ];

  const pinProvinces = provinceOptions.length > 1;

  const signal: Record<Wait, string> = { late: theme.c.risk, soon: theme.c.gold, recent: theme.c.ok };
  const onBand: Record<Wait, string> = { late: theme.c.riskOnForest, soon: theme.c.goldBright, recent: theme.c.okOnForest };
  const waitCounts = WAITS.map((key) => ({ key, count: forWait.filter((r) => waitOf(r.days) === key).length }));

  const summary = (
    <View style={desktop ? s.flex : null}>
      <View style={s.count}>
        <Txt variant="hero" numeric style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]} testID="inbox-total">
          {ready ? String(items.length) : "–"}
        </Txt>
        <View style={s.flex}>
          <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
            {t.briefing(items.length)}
          </Txt>
          {!folded && rows.length && rows[0].days != null ? (
            <Txt variant="small" style={s.soft}>
              {t.inbox.oldest(rows[0].days)}
            </Txt>
          ) : null}
        </View>
      </View>
    </View>
  );

  const waits = (
    <BandCells
      title={t.inbox.wait}
      folded={folded}
      ready={ready}
      selected={wait}
      onSelect={(key) => pick({ wait: wait === key ? null : key })()}
      cells={waitCounts.map(({ key, count }) => ({
        key,
        testID: `inbox-wait-${key}`,
        label: desktop ? t.inbox.waits[key] : t.inbox.waits[key].replace("jours", "j"),
        count,
        color: onBand[key],
      }))}
    />
  );

  const clear = () => {
    setType(null);
    setPicked([]);
    setWait(null);
    setSoon(false);
  };

  const status =
    loading && items.length === 0 ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
    ) : shown.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="inbox-empty">
          {items.length === 0 ? t.nothingToDecide : t.nothingPending}
        </Txt>
        {filtered ? (
          <Button testID="empty-clear" label={t.panel.clear} variant="secondary" compact onPress={clear} style={{ alignSelf: "flex-start" }} />
        ) : null}
      </Card>
    ) : null;

  const disc = (key: InboxQueueKey) => {
    const Icon = QUEUE_ICON[key] ?? FileText;
    return (
      <View style={s.disc}>
        <Icon size={18} color={theme.c.olive} strokeWidth={1.7} />
      </View>
    );
  };

  const refresh = <RefreshControl refreshing={loading && items.length > 0} onRefresh={() => void load()} />;

  const active = activeFilters(
    ["type", type && typeName(type), pick({ type: null })],
    ...provinces
      .filter((p) => picked.includes(p.code))
      .map((p): ActiveChoice => [`province-${p.code}`, p.name, pick({ picked: toggle(picked, p.code) })]),
    ["wait", wait && t.inbox.waits[wait], pick({ wait: null })],
    ["soon", soon && t.alertItems.answers_due.title, () => setSoon(false)],
  );

  if (desktop) {
    const columns: TableColumn<Row>[] = [
      {
        key: "file",
        title: t.cols.file,
        flex: 3,
        sortValue: ({ item }) => item.label,
        render: ({ item }) => (
          <View style={s.fileCell}>
            {disc(item.type)}
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={2}>
                {item.label}
              </Txt>
              <Txt variant="caption" tone="muted" numberOfLines={1}>
                {typeName(item.type)}
              </Txt>
            </View>
          </View>
        ),
      },
      {
        key: "org",
        title: t.cols.org,
        flex: 2,
        sortValue: ({ item }) => item.org_name,
        render: ({ item }) => (
          <>
            <Txt variant="small" numberOfLines={2}>
              {item.org_name ?? "—"}
            </Txt>
            {item.province_name ? (
              <Txt variant="caption" tone="muted" numberOfLines={1}>
                {item.province_name}
              </Txt>
            ) : null}
          </>
        ),
      },
      {
        key: "authority",
        title: t.queueCols.authority,
        width: wide ? 170 : 130,
        sortValue: ({ item }) => item.authority,
        render: ({ item }) => (
          <Txt variant="small" tone="muted" numberOfLines={2}>
            {item.authority}
          </Txt>
        ),
      },
      {
        key: "age",
        title: t.inbox.wait,
        width: 104,
        sortValue: ({ days }) => days,
        render: ({ item, days }) =>
          days != null ? (
            <View>
              <View style={s.waitLabel}>
                <View style={[s.dot, { backgroundColor: signal[waitOf(days)] }]} />
                <Txt variant="small" bold={days >= 3} tone={days >= 7 ? "risk" : "ink"} numberOfLines={1}>
                  {t.waitDays(days)}
                </Txt>
              </View>
              {item.answer_due ? (
                <Txt variant="caption" tone="muted">
                  {t.answerBy(frDate(item.answer_due))}
                </Txt>
              ) : null}
            </View>
          ) : null,
      },
    ];
    return (
      <ScrollView
        ref={page}
        style={[s.screen, THIN_SCROLL]}
        contentContainerStyle={s.page}
        refreshControl={refresh}
        onScroll={onScroll}
        scrollEventThrottle={16}
        testID="inbox-screen"
      >
        <StickyBand folded={folded}>
          {summary}
          {waits}
        </StickyBand>
        <View style={s.body}>
          <FilterPanel sections={[{ title: t.inbox.kind, options: typeOptions }]} />
          <View style={s.main}>
            <SectionHead
                title={filtered ? t.panel.results(shown.length) : t.inbox.all}
                action={active.length > 1 ? t.panel.clear : undefined}
                onAction={clear}
                testID="inbox-clear"
              >
                {active.length ? <ActiveFilters filters={active} /> : null}
              </SectionHead>
            {pinProvinces ? <FilterStrip title={t.cols.province} options={provinceOptions} stuck={folded} testID="inbox-provinces" /> : null}
            {status}
            {shown.length ? (
              <DataTable
                official
                pinHead={{ top: PIN_TOP + (pinProvinces ? STRIP_HEIGHT : 0), stuck: folded }}
                testID="inbox-table"
                rows={shown}
                rowKey={({ item }) => `${item.type}-${item.id}`}
                rowTestID={({ item }) => `inbox-item-${item.type}-${item.id}`}
                onRowPress={open}
                initialSort={{ key: "age", dir: -1 }}
                columns={columns}
              />
            ) : null}
          </View>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      refreshControl={refresh}
      stickyHeaderIndices={items.length ? [1] : undefined}
      testID="inbox-screen"
    >
      <View style={s.bandCard}>
        {summary}
        {waits}
      </View>
      {items.length ? <ChipStrip options={typeOptions} /> : null}
      {items.length && provinceOptions.length > 1 ? <ChipStrip options={provinceOptions} /> : null}
      {status}
      {shown.length ? (
        <Card style={s.register}>
          {shown.map((r, i) => {
            const { item, days } = r;
            return (
              <Pressable
                key={`${item.type}-${item.id}`}
                testID={`inbox-item-${item.type}-${item.id}`}
                onPress={() => open(r)}
                accessibilityRole="button"
                style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
              >
                {disc(item.type)}
                <View style={[s.flex, s.rowText]}>
                  <Txt variant="small" bold>
                    {item.label}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[item.org_name, item.province_name, t.authorityLine(item.authority)].filter(Boolean).join(" · ")}
                  </Txt>
                  {days != null ? (
                    <View style={s.waitLabel}>
                      <View style={[s.dot, { backgroundColor: signal[waitOf(days)] }]} />
                      <Txt variant="caption" bold={days >= 3} tone={days >= 7 ? "risk" : "ink"}>
                        {t.age(days)}
                      </Txt>
                    </View>
                  ) : null}
                  {item.answer_due ? (
                    <Txt variant="caption" tone="muted">
                      {t.answerBy(frDate(item.answer_due))}
                    </Txt>
                  ) : null}
                </View>
                <ChevronRight size={16} color={theme.c.muted} />
              </Pressable>
            );
          })}
        </Card>
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  page: { paddingBottom: 56 },
  flex: { flex: 1, minWidth: 0 },
  white: { color: th.c.onForest },
  soft: { color: th.c.onForestMuted },
  bandCard: { backgroundColor: th.c.forestDeep, borderRadius: th.radius.md, padding: th.space.lg, gap: th.space.lg },
  count: { flexDirection: "row", alignItems: "center", gap: th.space.lg },
  figure: { fontSize: 44, lineHeight: 50 },
  figureDesktop: { fontSize: 64, lineHeight: 70 },
  figureFolded: { fontSize: 32, lineHeight: 38 },
  waitLabel: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  body: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: th.space.xl,
    paddingHorizontal: th.space.xl,
    paddingTop: th.space.xl,
  },
  main: { flex: 1, minWidth: 0, gap: th.space.md },
  register: {
    padding: 0,
    gap: 0,
    borderRadius: th.radius.md,
    overflow: "hidden",
    shadowColor: th.c.shadow,
    shadowOpacity: th.scheme === "dark" ? 0.3 : 0.07,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
  },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  empty: { padding: th.space.xl, borderRadius: th.radius.md },
  fileCell: { flexDirection: "row", alignItems: "center", gap: th.space.md, alignSelf: "stretch" },
  disc: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: th.c.oliveSoft, borderWidth: 1, borderColor: th.c.line },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.md },
  rowText: { gap: 3 },
  pressed: { opacity: 0.7 },
}));
