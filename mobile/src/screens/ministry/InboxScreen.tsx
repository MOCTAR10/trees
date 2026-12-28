import { ChevronRight, FileText, Search } from "lucide-react-native";
import React, { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { getInboxItems, getProvinces, InboxItem, InboxQueueKey, ProvinceSummary } from "../../api/client";
import { frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Pill, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import FilterPanel, { ActiveChoice, ActiveFilters, activeFilters } from "./FilterPanel";
import { BandCells, ChipStrip, FilterStrip, Option, STRIP_HEIGHT, toggle } from "./filters";
import { QUEUE_ICON } from "./queueIcons";
import SectionHead from "./SectionHead";
import { daysSince, DECIDABLE, DomainKey, Due, dueOf, QUEUE_DOMAIN, workOrder } from "./shared";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold } from "./StickyBand";

const t = fr.ministry;

const DUES: Due[] = ["soon", "legal", "free"];
/** Files of an organisation that no title places in a province. */
const NO_PROVINCE = "none";
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** What the list showed when a file was opened, found again on the way back. */
export interface InboxView {
  items: InboxItem[];
  provinces: ProvinceSummary[];
  type: InboxQueueKey | null;
  picked: string[];
  due: Due | null;
  query: string;
  sort: { key: string; dir: 1 | -1 };
  y: number;
}

interface Props {
  initialType?: InboxQueueKey | null;
  /** Only the files whose legal answer is due soon. */
  initialSoon?: boolean;
  onOpenDomain: (key: DomainKey) => void;
  /** `queue`: the files shown, in their order. */
  onOpenItem?: (type: InboxQueueKey, id: number, queue: InboxItem[]) => void;
  view?: MutableRefObject<InboxView | null>;
  now?: Date;
}

/** Every file waiting for a Ministry decision, filterable by waiting time, type and province. */
export default function InboxScreen({ initialType, initialSoon = false, onOpenDomain, onOpenItem, view, now }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  const wide = width >= 1240;
  useDesktopBleed();
  const [before] = useState(() => view?.current ?? null);
  const [items, setItems] = useState<InboxItem[]>(before?.items ?? []);
  const [provinces, setProvinces] = useState<ProvinceSummary[]>(before?.provinces ?? []);
  const [type, setType] = useState<InboxQueueKey | null>(before ? before.type : (initialType ?? null));
  const [picked, setPicked] = useState<string[]>(before?.picked ?? []);
  const [due, setDue] = useState<Due | null>(before ? before.due : initialSoon ? "soon" : null);
  const [query, setQuery] = useState(before?.query ?? "");
  const [sort, setSort] = useState<InboxView["sort"]>(before?.sort ?? { key: "due", dir: 1 });
  const y = useRef(before?.y ?? 0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!before?.y) return;
    const frame = requestAnimationFrame(() => page.current?.scrollTo({ y: before.y, animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [before]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [rows, provs] = await Promise.all([getInboxItems(), getProvinces().catch(() => [])]);
      setItems((held) => rows.map((r) => ({ ...r, points: held.find((h) => h.id === r.id && h.type === r.type)?.points })));
      setProvinces(provs);
      getInboxItems(null, null, true)
        .then(setItems)
        .catch(() => undefined);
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
        .map((item) => ({ item, days: daysSince(item.created_at, now) }))
        .sort((a, b) => workOrder(a.item) - workOrder(b.item)),
    [items, now],
  );
  type Row = (typeof rows)[number];
  const isType = (r: Row) => !type || r.item.type === type;
  const isProvince = (r: Row) => !picked.length || picked.includes(r.item.province_code ?? NO_PROVINCE);
  const isDue = (r: Row) => !due || dueOf(r.item) === due;
  const words = plain(query).split(/\s+/).filter(Boolean);
  const isNamed = ({ item }: Row) => {
    if (!words.length) return true;
    const text = plain([item.label, item.org_name, item.reference, item.title_ref, item.province_name, typeName(item.type)].filter(Boolean).join(" "));
    return words.every((w) => text.includes(w));
  };
  const typeName = (key: InboxQueueKey) => t.types[key] ?? key;
  const named = rows.filter(isNamed);
  const shown = named.filter((r) => isType(r) && isProvince(r) && isDue(r));
  const forType = named.filter((r) => isProvince(r) && isDue(r));
  const forProvince = named.filter((r) => isType(r) && isDue(r));
  const forDue = named.filter((r) => isType(r) && isProvince(r));
  const oldest = Math.max(-1, ...rows.map((r) => r.days ?? -1));

  const ready = items.length > 0 || (!loading && !error);
  const filtered = !!(type || picked.length || due || words.length);
  const open = ({ item }: Row, order: Row[]) => {
    if (!onOpenItem || !DECIDABLE.includes(item.type)) {
      onOpenDomain(QUEUE_DOMAIN[item.type]);
      return;
    }
    if (view) view.current = { items, provinces, type, picked, due, query, sort, y: y.current };
    onOpenItem(
      item.type,
      item.id,
      order.map((r) => r.item).filter((i) => DECIDABLE.includes(i.type)),
    );
  };
  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: { type?: InboxQueueKey | null; picked?: string[]; due?: Due | null }) => () => {
    haptic("select");
    const kept = { type, picked, due, ...next };
    setType(kept.type);
    setPicked(kept.picked);
    setDue(kept.due);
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
    ...(picked.includes(NO_PROVINCE) || items.some((i) => !i.province_code)
      ? [
          {
            key: NO_PROVINCE,
            testID: "inbox-province-none",
            label: t.inbox.noProvince,
            count: forProvince.filter((r) => !r.item.province_code).length,
            on: picked.includes(NO_PROVINCE),
            onPress: pick({ picked: toggle(picked, NO_PROVINCE) }),
          },
        ]
      : []),
  ];

  const pinProvinces = provinceOptions.length > 1;

  const signal: Record<Due, string> = { soon: theme.c.risk, legal: theme.c.gold, free: theme.c.line };
  const onBand: Record<Due, string> = { soon: theme.c.riskOnForest, legal: theme.c.goldBright, free: theme.c.okOnForest };
  const today = (now ?? new Date()).toISOString().slice(0, 10);

  /** What the law asks for this file, then how long it has been here. */
  const answer = ({ item, days }: Row) => {
    const key = dueOf(item);
    return (
      <View>
        {item.answer_due ? (
          <View style={s.waitLabel}>
            <View style={[s.dot, { backgroundColor: signal[key] }]} />
            <Txt variant="small" bold tone={key === "soon" ? "risk" : "ink"}>
              {(item.answer_due < today ? t.inbox.duePast : t.inbox.dueOn)(frDate(item.answer_due))}
            </Txt>
          </View>
        ) : null}
        {days != null ? (
          <Txt variant={item.answer_due || !desktop ? "caption" : "small"} tone="muted">
            {t.inbox.received(days)}
          </Txt>
        ) : null}
      </View>
    );
  };
  const state = ({ points }: InboxItem) => {
    if (!points) return null;
    const tone = points.ko ? "risk" : points.warn ? "warn" : "ok";
    return <Pill tone={tone} label={points.ko ? t.inbox.blocked : points.warn ? t.inbox.points(points.warn) : t.inbox.ready} />;
  };
  const search = (
    <View style={s.search}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="inbox-search"
        style={s.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder={t.inbox.search}
        accessibilityLabel={t.inbox.search}
        placeholderTextColor={theme.c.muted}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </View>
  );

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
          {!folded && oldest >= 0 ? (
            <Txt variant="small" style={s.soft}>
              {t.inbox.oldest(oldest)}
            </Txt>
          ) : null}
        </View>
      </View>
    </View>
  );

  const dues = (
    <BandCells
      title={t.inbox.due}
      folded={folded}
      ready={ready}
      selected={due}
      onSelect={(key) => pick({ due: due === key ? null : key })()}
      cells={DUES.map((key) => ({
        key,
        testID: `inbox-due-${key}`,
        label: (desktop ? t.inbox.dues : t.inbox.duesShort)[key],
        count: forDue.filter((r) => dueOf(r.item) === key).length,
        color: onBand[key],
      }))}
    />
  );

  const clear = () => {
    setType(null);
    setPicked([]);
    setDue(null);
    setQuery("");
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
    ["none", picked.includes(NO_PROVINCE) && t.inbox.noProvince, pick({ picked: toggle(picked, NO_PROVINCE) })],
    ["due", due && t.inbox.dues[due], pick({ due: null })],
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
      ...(wide
        ? [
            {
              key: "authority",
              title: t.queueCols.authority,
              width: 130,
              sortValue: ({ item }: Row) => item.authority,
              render: ({ item }: Row) => (
                <Txt variant="small" tone="muted" numberOfLines={2}>
                  {item.authority}
                </Txt>
              ),
            },
          ]
        : []),
      {
        key: "state",
        title: t.inbox.state,
        width: 138,
        sortValue: ({ item }) => (item.points ? item.points.ko * 1000 + item.points.warn : null),
        render: ({ item }) => state(item),
      },
      {
        key: "due",
        title: t.inbox.due,
        width: wide ? 158 : 146,
        sortValue: ({ item }) => workOrder(item),
        render: answer,
      },
    ];
    return (
      <ScrollView
        ref={page}
        style={[s.screen, THIN_SCROLL]}
        contentContainerStyle={s.page}
        refreshControl={refresh}
        onScroll={(e) => {
          y.current = e.nativeEvent.contentOffset.y;
          onScroll(e);
        }}
        scrollEventThrottle={16}
        testID="inbox-screen"
      >
        <StickyBand folded={folded}>
          {summary}
          {dues}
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
            {search}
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
                onRowOpen={open}
                initialSort={sort}
                onSort={setSort}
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
      ref={page}
      onScroll={(e) => {
        y.current = e.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={32}
      keyboardShouldPersistTaps="handled"
      style={s.screen}
      contentContainerStyle={s.content}
      refreshControl={refresh}
      stickyHeaderIndices={items.length ? [2] : undefined}
      testID="inbox-screen"
    >
      <View style={s.bandCard}>
        {summary}
        {dues}
      </View>
      {search}
      {items.length ? <ChipStrip options={typeOptions} /> : null}
      {items.length && provinceOptions.length > 1 ? <ChipStrip options={provinceOptions} /> : null}
      {status}
      {shown.length ? (
        <Card style={s.register}>
          {shown.map((r, i) => {
            const { item } = r;
            return (
              <Pressable
                key={`${item.type}-${item.id}`}
                testID={`inbox-item-${item.type}-${item.id}`}
                onPress={() => open(r, shown)}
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
                  {answer(r)}
                  {state(item)}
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
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 46,
    paddingHorizontal: th.space.md,
    borderWidth: 1,
    borderColor: th.c.line,
    borderRadius: th.radius.md,
    backgroundColor: th.c.surface,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: th.c.ink, fontFamily: th.fonts.body, fontSize: 15 },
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
