import { ChevronRight, FileBadge, Handshake, Landmark, LucideIcon, Plus, Search, TreePine, Users } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { getOrganisationDirectory, getProvinces, getTitlesRegister, OrganisationEntry, ProvinceSummary, TitleEntry, TitleType } from "../../api/client";
import { frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import FilterPanel, { ActiveChoice, ActiveFilters, activeFilters } from "./FilterPanel";
import { BandCells, ChipStrip, FilterStrip, Option, STRIP_HEIGHT, toggle } from "./filters";
import SectionHead from "./SectionHead";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold } from "./StickyBand";
import { RegisterTitle } from "./TitleForms";

const t = fr.ministry;
const u = t.titles;

type State = "actif" | "provisoire" | "demande" | "fin";
const STATES: State[] = ["actif", "provisoire", "demande", "fin"];
const TYPES: TitleType[] = ["CFAD", "PFA", "PGG", "FC"];
export const TYPE_ICON: Record<TitleType, LucideIcon> = { CFAD: TreePine, PFA: FileBadge, PGG: Handshake, FC: Users };

function stateOf(e: TitleEntry): State {
  if (e.status === "actif" || e.status === "demande") return e.status;
  return e.status === "exploration" || e.status === "provisoire" ? "provisoire" : "fin";
}

const granted = (e: TitleEntry) => ["exploration", "provisoire", "actif"].includes(e.status);
const nameOf = (e: TitleEntry) => `${e.title_type} · ${e.reference ?? `n° ${e.id}`}`;

/** Whole days until an ISO date, negative once past. */
export function daysUntil(iso: string, now: Date = new Date()): number {
  return Math.ceil((new Date(`${iso.slice(0, 10)}T23:59:59`).getTime() - now.getTime()) / 86400000) - 1;
}

interface Filters {
  type: TitleType | null;
  provinces: string[];
  state: State | null;
}

/** National register of forest titles: who holds what, where, until when. */
export default function TitlesScreen({ onOpen }: { onOpen: (id: number) => void }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [titles, setTitles] = useState<TitleEntry[]>([]);
  const [provinces, setProvinces] = useState<ProvinceSummary[]>([]);
  const [orgs, setOrgs] = useState<OrganisationEntry[]>([]);
  const [filters, setFilters] = useState<Filters>({ type: null, provinces: [], state: null });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [rows, provs, directory] = await Promise.all([
        getTitlesRegister(),
        getProvinces().catch(() => []),
        getOrganisationDirectory().catch(() => []),
      ]);
      setTitles(rows);
      setProvinces(provs);
      setOrgs(directory);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { type, provinces: picked, state } = filters;
  const isType = (e: TitleEntry, f: Filters) => !f.type || e.title_type === f.type;
  const isProvince = (e: TitleEntry, f: Filters) => !f.provinces.length || (e.province_code != null && f.provinces.includes(e.province_code));
  const isState = (e: TitleEntry, f: Filters) => !f.state || stateOf(e) === f.state;
  const q = query.trim().toLowerCase();
  const found = q ? titles.filter((e) => [nameOf(e), e.holder_name].some((v) => v?.toLowerCase().includes(q))) : titles;
  const shown = found.filter((e) => isType(e, filters) && isProvince(e, filters) && isState(e, filters));
  const forType = found.filter((e) => isProvince(e, filters) && isState(e, filters));
  const forProvince = found.filter((e) => isType(e, filters) && isState(e, filters));
  const forState = found.filter((e) => isType(e, filters) && isProvince(e, filters));
  const ready = titles.length > 0 || (!loading && !error);

  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: Partial<Filters>) => () => {
    haptic("select");
    setFilters({ ...filters, ...next });
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };
  const clear = () => {
    setFilters({ type: null, provinces: [], state: null });
    setQuery("");
  };

  const typeOptions: Option[] = [
    { key: "all", testID: "title-type-all", label: u.allTypes, count: forType.length, on: !type, onPress: pick({ type: null }) },
    ...TYPES.map((key) => ({
      key,
      testID: `title-type-${key}`,
      label: u.types[key],
      count: forType.filter((e) => e.title_type === key).length,
      on: type === key,
      onPress: pick({ type: type === key ? null : key }),
    })),
  ];
  const provinceOptions: Option[] = [
    { key: "all", testID: "title-province-all", label: desktop ? t.inbox.everywhere : t.allProvinces, count: forProvince.length, on: !picked.length, onPress: pick({ provinces: [] }) },
    ...provinces
      .filter((p) => desktop || picked.includes(p.code) || titles.some((e) => e.province_code === p.code))
      .map((p) => ({
        key: p.code,
        testID: `title-province-${p.code}`,
        label: p.name,
        count: forProvince.filter((e) => e.province_code === p.code).length,
        on: picked.includes(p.code),
        onPress: pick({ provinces: toggle(picked, p.code) }),
      })),
  ];
  const pinProvinces = provinceOptions.length > 1;

  const onBand: Record<State, string> = {
    actif: theme.c.okOnForest,
    provisoire: theme.c.onForestMuted,
    demande: theme.c.goldBright,
    fin: theme.c.riskOnForest,
  };
  const onPage: Record<State, string> = { actif: theme.c.ok, provisoire: theme.c.olive, demande: theme.c.gold, fin: theme.c.risk };
  const area = titles.filter(granted).reduce((sum, e) => sum + (e.surface_ha ?? 0), 0);

  const summary = (
    <View style={[s.count, desktop && s.flex]}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
        testID="title-total"
      >
        {ready ? String(titles.length) : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {u.registered(ready ? titles.length : 2)}
        </Txt>
        {!folded && area ? (
          <Txt variant="small" style={s.soft}>
            {t.orgs.granted(t.surface(area))}
          </Txt>
        ) : null}
      </View>
    </View>
  );
  const states = (
    <BandCells
      title={u.state}
      folded={folded}
      ready={ready}
      selected={state}
      onSelect={(key) => pick({ state: state === key ? null : key })()}
      cells={STATES.map((key) => ({
        key,
        testID: `title-state-${key}`,
        label: u.states[key],
        count: forState.filter((e) => stateOf(e) === key).length,
        color: onBand[key],
      }))}
    />
  );

  const search = (
    <View style={[s.search, desktop && s.flex]}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="title-search"
        style={s.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder={u.search}
        accessibilityLabel={u.search}
        placeholderTextColor={theme.c.muted}
        autoCapitalize="none"
      />
    </View>
  );
  const add = (
    <Button testID="title-new" label={t.registerTitle} compact onPress={() => setCreating(true)} icon={<Plus size={16} color={theme.c.onOlive} />} style={s.add} />
  );

  const seal = (e: TitleEntry) => {
    const Icon = TYPE_ICON[e.title_type] ?? Landmark;
    return (
      <View style={s.seal}>
        <Icon size={19} color={theme.c.goldBright} strokeWidth={1.6} />
      </View>
    );
  };
  const stateLines = (e: TitleEntry) => {
    const key = stateOf(e);
    return (
      <View style={s.lines}>
        <View style={s.line}>
          <View style={[s.dot, { backgroundColor: onPage[key] }]} />
          <Txt variant={desktop ? "small" : "caption"} tone={key === "fin" ? "risk" : key === "actif" ? "ok" : "ink"}>
            {u.stateOne[e.status] ?? e.status}
          </Txt>
        </View>
        {e.pending && key !== "demande" ? (
          <View style={s.line}>
            <View style={[s.dot, { backgroundColor: theme.c.gold }]} />
            <Txt variant={desktop ? "small" : "caption"}>{u.pending(e.pending)}</Txt>
          </View>
        ) : null}
      </View>
    );
  };
  const ends = (e: TitleEntry) => {
    if (!e.ends_at) return null;
    const left = daysUntil(e.ends_at);
    return { date: frDate(e.ends_at), note: left < 0 ? u.overdue : left <= 365 ? u.daysLeft(left) : null, late: left < 0 };
  };

  const status =
    loading && titles.length === 0 ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
    ) : shown.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="title-empty">
          {titles.length === 0 ? u.none : u.noMatch}
        </Txt>
        {type || picked.length || state || q ? (
          <Button testID="empty-clear" label={t.panel.clear} variant="secondary" compact onPress={clear} style={{ alignSelf: "flex-start" }} />
        ) : null}
      </Card>
    ) : null;

  const refresh = <RefreshControl refreshing={loading && titles.length > 0} onRefresh={() => void load()} />;
  const dialog = <RegisterTitle visible={creating} orgs={orgs} provinces={provinces} onClose={() => setCreating(false)} onDone={onOpen} />;

  const active = activeFilters(
    ["type", type && u.types[type], pick({ type: null })],
    ...provinces
      .filter((p) => picked.includes(p.code))
      .map((p): ActiveChoice => [`province-${p.code}`, p.name, pick({ provinces: toggle(picked, p.code) })]),
    ["state", state && u.states[state], pick({ state: null })],
  );

  if (desktop) {
    const columns: TableColumn<TitleEntry>[] = [
      {
        key: "title",
        title: u.title,
        flex: 2.6,
        sortValue: nameOf,
        render: (e) => (
          <View style={s.nameCell}>
            {seal(e)}
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={2}>
                {nameOf(e)}
              </Txt>
              <Txt variant="caption" tone="muted" numberOfLines={2}>
                {e.holder_name ?? u.noHolder}
              </Txt>
            </View>
          </View>
        ),
      },
      {
        key: "province",
        title: t.cols.province,
        flex: 1.1,
        sortValue: (e) => e.province_name,
        render: (e) => (
          <Txt variant="small" tone={e.province_name ? "ink" : "muted"} numberOfLines={2}>
            {e.province_name ?? "—"}
          </Txt>
        ),
      },
      {
        key: "surface",
        title: t.orgs.surface,
        width: wide ? 150 : 128,
        sortValue: (e) => e.surface_ha ?? 0,
        render: (e) => (
          <>
            <Txt variant="small" numeric tone={e.surface_ha ? "ink" : "muted"}>
              {e.surface_ha ? t.surface(e.surface_ha) : "—"}
            </Txt>
            <Txt variant="caption" tone="muted">
              {u.aacs(e.aac_open, e.aac)}
            </Txt>
          </>
        ),
      },
      {
        key: "ends",
        title: u.ends,
        width: 104,
        sortValue: (e) => e.ends_at,
        render: (e) => {
          const end = ends(e);
          return end ? (
            <>
              <Txt variant="small" numeric tone={end.late ? "risk" : "ink"}>
                {end.date}
              </Txt>
              {end.note ? (
                <Txt variant="caption" tone={end.late ? "risk" : "muted"}>
                  {end.note}
                </Txt>
              ) : null}
            </>
          ) : (
            <Txt variant="small" tone="muted">
              —
            </Txt>
          );
        },
      },
      { key: "state", title: u.state, width: wide ? 180 : 156, sortValue: (e) => STATES.indexOf(stateOf(e)), render: stateLines },
    ];
    return (
      <View style={s.screen} testID="titles-screen">
        <ScrollView
          ref={page}
          style={[s.flex, THIN_SCROLL]}
          contentContainerStyle={s.page}
          refreshControl={refresh}
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
        >
          <StickyBand folded={folded}>
            {summary}
            {states}
          </StickyBand>
          <View style={s.body}>
            <FilterPanel sections={[{ title: u.type, options: typeOptions }]} />
            <View style={s.main}>
              <SectionHead
                title={type || picked.length || state || q ? t.panel.results(shown.length) : u.all}
                action={active.length + (q ? 1 : 0) > 1 ? t.panel.clear : undefined}
                onAction={clear}
                testID="title-clear"
              >
                {active.length ? <ActiveFilters filters={active} /> : null}
              </SectionHead>
              <View style={s.tools}>
                {search}
                {add}
              </View>
              {pinProvinces ? <FilterStrip title={t.cols.province} options={provinceOptions} stuck={folded} testID="title-provinces" /> : null}
              {status}
              {shown.length ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP + (pinProvinces ? STRIP_HEIGHT : 0), stuck: folded }}
                  testID="titles-table"
                  rows={shown}
                  rowKey={(e) => String(e.id)}
                  rowTestID={(e) => `title-${e.id}`}
                  onRowPress={(e) => onOpen(e.id)}
                  initialSort={{ key: "title" }}
                  columns={columns}
                />
              ) : null}
            </View>
          </View>
        </ScrollView>
        {dialog}
      </View>
    );
  }

  return (
    <View style={s.screen} testID="titles-screen">
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {states}
        </View>
        {search}
        {titles.length ? <ChipStrip options={typeOptions} /> : null}
        {titles.length && pinProvinces ? <ChipStrip options={provinceOptions} /> : null}
        {status}
        {shown.length ? (
          <Card style={s.register}>
            {shown.map((e, i) => {
              const end = ends(e);
              return (
                <Pressable
                  key={e.id}
                  testID={`title-${e.id}`}
                  onPress={() => onOpen(e.id)}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
                >
                  {seal(e)}
                  <View style={[s.flex, s.rowText]}>
                    <Txt variant="small" bold>
                      {nameOf(e)}
                    </Txt>
                    <Txt variant="caption" tone="muted">
                      {[e.holder_name ?? u.noHolder, e.surface_ha ? t.surface(e.surface_ha) : null, e.province_name].filter(Boolean).join(" · ")}
                    </Txt>
                    {stateLines(e)}
                    {end ? (
                      <Txt variant="caption" tone={end.late ? "risk" : "muted"}>
                        {[`${u.ends} ${end.date}`, end.note].filter(Boolean).join(" · ")}
                      </Txt>
                    ) : null}
                  </View>
                  <ChevronRight size={16} color={theme.c.muted} />
                </Pressable>
              );
            })}
          </Card>
        ) : null}
        {add}
      </ScrollView>
      {dialog}
    </View>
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
  tools: { flexDirection: "row", alignItems: "center", gap: th.space.md },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 44,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
    paddingHorizontal: th.space.md,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 42, color: th.c.ink, fontFamily: th.fonts.body, fontSize: 15 },
  add: { minHeight: 44 },
  nameCell: { flexDirection: "row", alignItems: "center", gap: th.space.md, alignSelf: "stretch" },
  seal: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: th.c.forest,
    borderWidth: 1.5,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  lines: { gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  empty: { padding: th.space.xl, borderRadius: th.radius.md },
  register: { padding: 0, gap: 0, borderRadius: th.radius.md, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.md },
  rowText: { gap: 3 },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  pressed: { opacity: 0.7 },
}));
