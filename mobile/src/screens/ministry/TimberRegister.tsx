import { Axe, Building2, FileDown, Layers, Search, ScanLine, ShieldCheck, TreePine } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { getTimberRegister, RegistryStatus, TimberFilters, TimberFlag, TimberGroup, TimberRegister as Register, TimberTree } from "../../api/client";
import { dec, frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportTimberPdf, sharePdf } from "../../pdf";
import { haptic } from "../../utils/haptics";
import { treeLabel } from "../../utils/trees";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import { BandCells, ChipStrip, FilterRegister, FilterStrip, Option, STRIP_HEIGHT } from "./filters";
import SectionHead from "./SectionHead";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold, usePinnedColumn } from "./StickyBand";
import TreeSheet from "./TreeSheet";

const t = fr.ministry;
const u = fr.timber;

const STAGES: RegistryStatus[] = ["inventorie", "abattu", "transporte", "receptionne", "transforme"];
const FLAGS: { key: TimberFlag; Icon: typeof Axe }[] = [
  { key: "sans_reference", Icon: Axe },
  { key: "sans_scan", Icon: ScanLine },
  { key: "a_preserver", Icon: ShieldCheck },
];
/** Longest list of choices in the side column; beyond, the search finds the company or the AAC. */
const CHOICES = 8;
const TYPING_MS = 300;

type Filters = Required<Omit<TimberFilters, "q">>;
const NONE: Filters = { stage: null, province: null, org_id: null, aac_id: null, flag: null };

interface Choice {
  id: number;
  label: string;
  count: number;
}

/** National register of the trees: where each one stands between the inventory and the mill. */
export default function TimberRegister() {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const { folded, onScroll } = useBandFold();
  const pinned = usePinnedColumn();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [data, setData] = useState<Register | null>(null);
  const [filters, setFilters] = useState<Filters>(NONE);
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [opened, setOpened] = useState<TimberTree | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const asked = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), TYPING_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const mine = ++asked.current;
    setLoading(true);
    setError(false);
    getTimberRegister({ ...filters, q }).then(
      (v) => {
        if (mine !== asked.current) return;
        setData(v);
        setLoading(false);
      },
      () => {
        if (mine !== asked.current) return;
        setError(true);
        setLoading(false);
      },
    );
  }, [filters, q, reload]);

  const groups = data?.groups ?? [];
  const items = data?.items ?? [];
  const matches = (g: TimberGroup, f: Filters) =>
    (!f.stage || g.status === f.stage) &&
    (!f.province || g.province_code === f.province) &&
    (f.org_id == null || g.org_id === f.org_id) &&
    (f.aac_id == null || g.aac_id === f.aac_id);
  /** Trees behind a choice, the other filters staying as they are. */
  const count = (next: Partial<Filters>) => {
    const f = { ...filters, ...next };
    return groups.reduce((sum, g) => sum + (matches(g, f) ? (f.flag ? g[f.flag] : g.trees) : 0), 0);
  };
  const total = count({});
  const everything = groups.reduce((sum, g) => sum + g.trees, 0);
  const ready = data != null;
  const filtered = q !== "" || Object.values(filters).some((v) => v != null);

  /** Applies one filter; the others are dropped when nothing would match all of them, so a choice never leads nowhere. */
  const pick = (next: Partial<Filters>) => () => {
    haptic("select");
    setFilters(count(next) ? { ...filters, ...next } : { ...NONE, ...next });
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };
  const clear = () => {
    setFilters(NONE);
    setQuery("");
    setQ("");
  };

  const choices = (idOf: (g: TimberGroup) => number | null, labelOf: (g: TimberGroup) => string, selected: number | null, countOf: (id: number) => number): Choice[] => {
    const seen = new Map<number, string>();
    groups.forEach((g) => {
      const id = idOf(g);
      if (id != null) seen.set(id, labelOf(g));
    });
    const all = [...seen].map(([id, label]) => ({ id, label, count: countOf(id) }));
    all.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr", { numeric: true }));
    return all.filter((c, i) => i < CHOICES || c.id === selected);
  };
  const companies = choices((g) => g.org_id, (g) => g.org_name ?? u.noCompany, filters.org_id, (id) => count({ org_id: id, aac_id: null }));
  const aacs =
    filters.org_id == null
      ? []
      : choices((g) => (g.org_id === filters.org_id ? g.aac_id : null), (g) => g.aac_label ?? u.noAac, filters.aac_id, (id) => count({ aac_id: id }));

  const companyOptions: Option[] = [
    { key: "all", testID: "timber-org-all", label: u.allCompanies, count: count({ org_id: null, aac_id: null }), on: filters.org_id == null, onPress: pick({ org_id: null, aac_id: null }), Icon: Building2 },
    ...companies.map((c) => ({
      key: String(c.id),
      testID: `timber-org-${c.id}`,
      label: c.label,
      count: c.count,
      on: filters.org_id === c.id,
      onPress: pick({ org_id: filters.org_id === c.id ? null : c.id, aac_id: null }),
      Icon: Building2,
    })),
  ];
  const aacOptions: Option[] = aacs.length
    ? [
        { key: "all", testID: "timber-aac-all", label: u.allAacs, count: count({ aac_id: null }), on: filters.aac_id == null, onPress: pick({ aac_id: null }), Icon: Layers },
        ...aacs.map((c) => ({
          key: String(c.id),
          testID: `timber-aac-${c.id}`,
          label: c.label,
          count: c.count,
          on: filters.aac_id === c.id,
          onPress: pick({ aac_id: filters.aac_id === c.id ? null : c.id }),
          Icon: Layers,
        })),
      ]
    : [];
  const flagOptions: Option[] = FLAGS.map(({ key, Icon }) => ({
    key,
    testID: `timber-flag-${key}`,
    label: u.flags[key],
    count: count({ flag: key }),
    on: filters.flag === key,
    onPress: pick({ flag: filters.flag === key ? null : key }),
    Icon,
  }));
  const provinces = [...new Map(groups.filter((g) => g.province_code).map((g) => [g.province_code as string, g.province_name ?? ""]))].sort((a, b) =>
    a[1].localeCompare(b[1], "fr"),
  );
  const provinceOptions: Option[] = [
    { key: "all", testID: "timber-province-all", label: desktop ? t.inbox.everywhere : t.allProvinces, count: count({ province: null }), on: !filters.province, onPress: pick({ province: null }) },
    ...provinces.map(([code, name]) => ({
      key: code,
      testID: `timber-province-${code}`,
      label: name,
      count: count({ province: code }),
      on: filters.province === code,
      onPress: pick({ province: filters.province === code ? null : code }),
    })),
  ];
  const pinProvinces = provinces.length > 1;

  const onBand: Record<string, string> = {
    inventorie: theme.c.onForestMuted,
    abattu: theme.c.goldBright,
    transporte: "#8FB8E8",
    receptionne: "#B7D36B",
    transforme: theme.c.okOnForest,
  };
  const onPage: Record<string, string> = {
    inventorie: theme.c.muted,
    abattu: theme.c.gold,
    transporte: theme.c.info,
    receptionne: theme.c.olive,
    transforme: theme.c.ok,
  };

  const summary = (
    <View style={[s.count, desktop && s.flex]}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
        testID="timber-total"
      >
        {ready ? everything.toLocaleString("fr-FR") : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {u.followed(ready ? everything : 2)}
        </Txt>
        {folded ? null : (
          <Txt variant="small" style={s.soft}>
            {u.intro}
          </Txt>
        )}
      </View>
    </View>
  );
  const stages = (
    <BandCells
      title={u.path}
      folded={folded}
      ready={ready}
      selected={filters.stage}
      onSelect={(key) => pick({ stage: filters.stage === key ? null : key })()}
      cells={STAGES.map((key) => ({
        key,
        testID: `timber-stage-${key}`,
        label: u.stages[key as keyof typeof u.stages],
        count: count({ stage: key }),
        color: onBand[key],
      }))}
    />
  );

  const search = (
    <View style={[s.search, desktop && s.flex]}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="timber-search"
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
  const exportPdf = async () => {
    setExporting(true);
    setExportError(false);
    try {
      await sharePdf(await exportTimberPdf({ ...filters, q }));
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };
  const exportButton = (
    <Button
      testID="timber-export"
      label={exporting ? fr.common.exporting : u.exportPdf}
      variant="secondary"
      compact
      disabled={!items.length}
      loading={exporting}
      onPress={() => void exportPdf()}
      icon={<FileDown size={16} color={theme.c.olive} />}
      style={s.add}
    />
  );

  const seal = (
    <View style={s.seal}>
      <TreePine size={19} color={theme.c.goldBright} strokeWidth={1.6} />
    </View>
  );
  const speciesOf = (e: TimberTree) => e.species_common ?? e.species_scientific_name ?? "—";
  const inventoryDbh = (e: TimberTree) => (e.measured_dbh_cm != null ? u.cm(dec(e.measured_dbh_cm)) : "—");
  const scanDbh = (e: TimberTree) => (e.scan_dbh_cm != null ? u.scan(dec(e.scan_dbh_cm)) : u.noScan);
  const stage = (e: TimberTree) => (
    <View style={s.line}>
      <View style={[s.dot, { backgroundColor: onPage[e.status] }]} />
      <Txt variant={desktop ? "small" : "caption"}>{u.stageOne[e.status] ?? e.status}</Txt>
    </View>
  );
  const stageNote = (e: TimberTree) => (e.kept ? u.keep : e.felled_at ? `${fr.live.felled} ${frDate(e.felled_at)}` : null);

  const status =
    loading && !data ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => setReload((n) => n + 1) }} />
    ) : items.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="timber-empty">
          {filtered ? u.noMatch : u.none}
        </Txt>
      </Card>
    ) : null;
  const notes = (
    <>
      {exportError ? (
        <Txt variant="small" tone="risk">
          {u.exportError}
        </Txt>
      ) : null}
      {items.length && total > items.length ? (
        <Txt variant="caption" tone="muted" testID="timber-capped">
          {u.capped(items.length, total)}
        </Txt>
      ) : null}
    </>
  );
  const refresh = <RefreshControl refreshing={loading && data != null} onRefresh={() => setReload((n) => n + 1)} />;
  const sheet = opened ? <TreeSheet tree={opened} onClose={() => setOpened(null)} /> : null;

  if (desktop) {
    const columns: TableColumn<TimberTree>[] = [
      {
        key: "tree",
        title: u.cols.tree,
        flex: 1.7,
        sortValue: (e) => e.painted_number ?? e.tree_code,
        render: (e) => (
          <View style={s.nameCell}>
            {seal}
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={1}>
                {treeLabel(e)}
              </Txt>
              <Txt variant="caption" tone="muted" numberOfLines={1}>
                {speciesOf(e)}
              </Txt>
            </View>
          </View>
        ),
      },
      {
        key: "dbh",
        title: u.cols.dbh,
        width: 136,
        sortValue: (e) => e.measured_dbh_cm,
        render: (e) => (
          <>
            <Txt variant="small" numeric>
              {inventoryDbh(e)}
            </Txt>
            <Txt variant="caption" tone="muted">
              {scanDbh(e)}
            </Txt>
          </>
        ),
      },
      {
        key: "aac",
        title: u.cols.aac,
        flex: 2.2,
        sortValue: (e) => `${e.aac_label ?? ""} ${e.org_name ?? ""}`,
        render: (e) => (
          <>
            <Txt variant="small" numberOfLines={1}>
              {e.aac_label ?? u.noAac}
            </Txt>
            <Txt variant="caption" tone="muted" numberOfLines={1}>
              {[e.org_name ?? u.noCompany, e.province_name].filter(Boolean).join(" · ")}
            </Txt>
          </>
        ),
      },
      {
        key: "stage",
        title: u.cols.stage,
        width: 150,
        sortValue: (e) => STAGES.indexOf(e.status),
        render: (e) => (
          <>
            {stage(e)}
            {stageNote(e) ? (
              <Txt variant="caption" tone="muted">
                {stageNote(e)}
              </Txt>
            ) : null}
          </>
        ),
      },
      {
        key: "ref",
        title: u.cols.ref,
        width: wide ? 150 : 120,
        sortValue: (e) => (e.needs_ref ? "0" : e.sntbg_ref),
        render: (e) => (
          <Txt variant="small" tone={e.needs_ref ? "warn" : e.sntbg_ref ? "ink" : "muted"} numberOfLines={2}>
            {e.sntbg_ref ?? (e.needs_ref ? u.toComplete : "—")}
          </Txt>
        ),
      },
    ];
    return (
      <View style={s.screen} testID="timber-register">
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
            {stages}
          </StickyBand>
          <View style={s.body}>
            <View style={[s.side, s.tail, wide && s.sideWide, pinned.style]} onLayout={pinned.onLayout}>
              <FilterRegister title={u.watch} options={flagOptions} />
              <FilterRegister title={u.company} options={companyOptions} />
              {aacOptions.length ? <FilterRegister title={u.aac} options={aacOptions} /> : null}
            </View>
            <View style={s.main}>
              <SectionHead
                title={
                  [
                    filters.stage && u.stages[filters.stage as keyof typeof u.stages],
                    filters.flag && u.flags[filters.flag],
                    aacs.find((c) => c.id === filters.aac_id)?.label ?? companies.find((c) => c.id === filters.org_id)?.label,
                    provinces.find(([code]) => code === filters.province)?.[1],
                  ]
                    .filter(Boolean)
                    .join(" · ") || u.all
                }
                action={filtered ? t.inbox.clear : undefined}
                onAction={clear}
                testID="timber-clear"
              />
              <View style={s.tools}>
                {search}
                {exportButton}
              </View>
              {pinProvinces ? <FilterStrip title={t.cols.province} options={provinceOptions} stuck={folded} testID="timber-provinces" /> : null}
              {status}
              {items.length && !error ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP + (pinProvinces ? STRIP_HEIGHT : 0), stuck: folded }}
                  testID="timber-table"
                  rows={items}
                  rowKey={(e) => e.tree_code}
                  rowTestID={(e) => `timber-${e.tree_code}`}
                  onRowPress={setOpened}
                  columns={columns}
                />
              ) : null}
              {notes}
            </View>
          </View>
        </ScrollView>
        {sheet}
      </View>
    );
  }

  return (
    <View style={s.screen} testID="timber-register">
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {stages}
        </View>
        {search}
        {everything ? <ChipStrip options={flagOptions} /> : null}
        {companies.length > 1 ? <ChipStrip options={companyOptions} /> : null}
        {aacOptions.length ? <ChipStrip options={aacOptions} /> : null}
        {pinProvinces ? <ChipStrip options={provinceOptions} /> : null}
        {status}
        {items.length && !error ? (
          <Card style={s.register}>
            {items.map((e, i) => (
              <Pressable
                key={e.tree_code}
                testID={`timber-${e.tree_code}`}
                onPress={() => setOpened(e)}
                accessibilityRole="button"
                style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
              >
                {seal}
                <View style={[s.flex, s.rowText]}>
                  <Txt variant="small" bold>
                    {`${treeLabel(e)} · ${speciesOf(e)}`}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[e.org_name, e.aac_label].filter(Boolean).join(" · ")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {`${inventoryDbh(e)} · ${scanDbh(e)}`}
                  </Txt>
                  {stage(e)}
                  {e.needs_ref || e.sntbg_ref || e.kept ? (
                    <Txt variant="caption" tone={e.needs_ref ? "warn" : "muted"}>
                      {e.kept ? u.keep : `${u.cols.ref} : ${e.sntbg_ref ?? u.toComplete}`}
                    </Txt>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </Card>
        ) : null}
        {notes}
        {exportButton}
      </ScrollView>
      {sheet}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  page: { paddingBottom: 56 },
  tail: { gap: th.space.lg },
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
  side: { width: 216, borderRadius: th.radius.md },
  sideWide: { width: 264 },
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
