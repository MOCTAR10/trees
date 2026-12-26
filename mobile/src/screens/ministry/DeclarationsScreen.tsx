import { Axe, ChevronRight, Info, Landmark, Search } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { Declaration, DeclarationStatus, listDeclarations } from "../../api/client";
import { frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { useTheme } from "../../design/ThemeProvider";
import { Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { motion } from "../../web/DesktopFrame";
import { useRegisterStyles } from "./DocumentsScreen";
import { BandCells, ChipStrip, FilterRegister, Option } from "./filters";
import SectionHead from "./SectionHead";
import { daysSince } from "./shared";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold, usePinnedColumn } from "./StickyBand";

const t = fr.ministry;
const w = t.declarations;

type State = "verifier" | "conforme" | "refusee";
const STATES: State[] = ["verifier", "conforme", "refusee"];
const STATE_OF: Record<DeclarationStatus, State> = { soumise: "verifier", autorisee: "conforme", rejetee: "refusee" };
const TYPES = ["CFAD", "PFA", "PGG", "FC"];

const typeOf = (e: Declaration) => (e.permit_type === "foret_communautaire" ? "FC" : e.permit_type);
const total = (rows: Declaration[], key: "line_count" | "felled_count") => rows.reduce((sum, e) => sum + (e[key] ?? 0), 0);

export interface DeclarationFilters {
  type: string | null;
  state: State | null;
}
export const NO_DECLARATION_FILTER: DeclarationFilters = { type: null, state: null };

interface Props {
  onOpen: (id: number) => void;
  initialFilters?: DeclarationFilters;
  onFilters?: (filters: DeclarationFilters) => void;
}

/** National register of the trees the companies intend to fell: verified here, felled and recorded in the SNTBG. */
export default function DeclarationsScreen({ onOpen, initialFilters = NO_DECLARATION_FILTER, onFilters }: Props) {
  const theme = useTheme();
  const s = useRegisterStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const { folded, onScroll } = useBandFold();
  const pinned = usePinnedColumn();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [declarations, setDeclarations] = useState<Declaration[]>([]);
  const [filters, setLocalFilters] = useState<DeclarationFilters>(initialFilters);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const setFilters = (next: DeclarationFilters) => {
    setLocalFilters(next);
    onFilters?.(next);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setDeclarations(await listDeclarations());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { type, state } = filters;
  const isType = (e: Declaration, f: DeclarationFilters) => !f.type || typeOf(e) === f.type;
  const isState = (e: Declaration, f: DeclarationFilters) => !f.state || STATE_OF[e.status] === f.state;
  const q = query.trim().toLowerCase();
  const found = q
    ? declarations.filter((e) => [w.number(e.id), e.permit_number, e.org_name, e.aac_label, e.ufa_label].some((v) => v?.toLowerCase().includes(q)))
    : declarations;
  const shown = found.filter((e) => isType(e, filters) && isState(e, filters));
  const forType = found.filter((e) => isState(e, filters));
  const forState = found.filter((e) => isType(e, filters));
  const ready = declarations.length > 0 || (!loading && !error);

  /** Applies one filter; the other is dropped when nothing would match both, so a choice never leads nowhere. */
  const pick = (next: Partial<DeclarationFilters>) => () => {
    haptic("select");
    const all = { ...filters, ...next };
    setFilters(found.some((e) => isType(e, all) && isState(e, all)) ? all : { ...NO_DECLARATION_FILTER, ...next });
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };
  const clear = () => {
    setFilters(NO_DECLARATION_FILTER);
    setQuery("");
  };

  const typeOptions: Option[] = [
    { key: "all", testID: "declaration-type-all", label: w.allTypes, count: forType.length, on: !type, onPress: pick({ type: null }) },
    ...TYPES.map((key) => ({
      key,
      testID: `declaration-type-${key}`,
      label: w.types[key],
      count: forType.filter((e) => typeOf(e) === key).length,
      on: type === key,
      onPress: pick({ type: type === key ? null : key }),
      Icon: Landmark,
    })),
  ];

  const onBand: Record<State, string> = { verifier: theme.c.goldBright, conforme: theme.c.okOnForest, refusee: theme.c.riskOnForest };
  const trees = total(declarations, "line_count");

  const summary = (
    <View style={[s.count, desktop && s.flex]}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
        testID="declaration-total"
      >
        {ready ? String(declarations.length) : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {w.registered(ready ? declarations.length : 2)}
        </Txt>
        {!folded && trees ? (
          <Txt variant="small" style={s.soft} testID="declaration-trees">
            {w.trees(trees, total(declarations, "felled_count"))}
          </Txt>
        ) : null}
      </View>
    </View>
  );
  const states = (
    <BandCells
      title={w.state}
      folded={folded}
      ready={ready}
      selected={state}
      onSelect={(key) => pick({ state: state === key ? null : key })()}
      cells={STATES.map((key) => ({
        key,
        testID: `declaration-state-${key}`,
        label: w.states[key],
        count: forState.filter((e) => STATE_OF[e.status] === key).length,
        color: onBand[key],
      }))}
    />
  );

  const role = (
    <Card style={s.note} testID="declaration-role">
      <Info size={18} color={theme.c.olive} strokeWidth={1.8} />
      <View style={[s.flex, s.rowText]}>
        <Txt variant="small" bold>
          {w.roleTitle}
        </Txt>
        <Txt variant="small">{w.role}</Txt>
        <Txt variant="small" tone="muted">
          {w.sntbg}
        </Txt>
      </View>
    </Card>
  );

  const search = (
    <View style={s.search}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="declaration-search"
        style={s.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder={w.search}
        accessibilityLabel={w.search}
        placeholderTextColor={theme.c.muted}
        autoCapitalize="none"
      />
    </View>
  );

  const seal = (
    <View style={s.seal}>
      <Axe size={19} color={theme.c.goldBright} strokeWidth={1.6} />
    </View>
  );
  const treeLines = (e: Declaration) => (
    <>
      <Txt variant="small" numeric>
        {fr.felling.treesCount(e.line_count ?? 0)}
      </Txt>
      {e.status === "autorisee" ? (
        <Txt variant="caption" tone="muted">
          {w.felled(e.felled_count ?? 0, e.line_count ?? 0)}
        </Txt>
      ) : null}
      {e.flagged_count ? (
        <Txt variant="caption" tone="warn">
          {w.flagged(e.flagged_count)}
        </Txt>
      ) : null}
    </>
  );
  const stateLines = (e: Declaration) => {
    const color = { soumise: theme.c.gold, autorisee: theme.c.ok, rejetee: theme.c.risk }[e.status];
    const tone = ({ soumise: "ink", autorisee: "ok", rejetee: "risk" } as const)[e.status];
    const days = e.status === "soumise" ? daysSince(e.created_at) : null;
    return (
      <View style={s.lines}>
        <View style={s.line}>
          <View style={[s.dot, { backgroundColor: color }]} />
          <Txt variant={desktop ? "small" : "caption"} tone={tone}>
            {fr.felling.status[e.status]}
          </Txt>
        </View>
        {days != null ? (
          <Txt variant="caption" tone={days >= 7 ? "risk" : "muted"}>
            {t.waitDays(days)}
          </Txt>
        ) : null}
      </View>
    );
  };

  const status =
    loading && declarations.length === 0 ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
    ) : shown.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="declaration-empty">
          {declarations.length === 0 ? w.none : w.noMatch}
        </Txt>
      </Card>
    ) : null;

  const refresh = <RefreshControl refreshing={loading && declarations.length > 0} onRefresh={() => void load()} />;

  if (desktop) {
    const columns: TableColumn<Declaration>[] = [
      {
        key: "declaration",
        title: w.declaration,
        flex: 1.7,
        sortValue: (e) => e.id,
        render: (e) => (
          <View style={s.nameCell}>
            {seal}
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={2}>
                {w.number(e.id)}
              </Txt>
              <Txt variant="caption" tone="muted">
                {frDate(e.created_at)}
              </Txt>
            </View>
          </View>
        ),
      },
      {
        key: "org",
        title: t.organisation,
        flex: 1.8,
        sortValue: (e) => e.org_name,
        render: (e) => (
          <>
            <Txt variant="small" numberOfLines={2}>
              {e.org_name ?? "—"}
            </Txt>
            {e.province_name ? (
              <Txt variant="caption" tone="muted">
                {e.province_name}
              </Txt>
            ) : null}
          </>
        ),
      },
      {
        key: "aac",
        title: "AAC",
        flex: 1.7,
        sortValue: (e) => e.aac_label,
        render: (e) => (
          <>
            <Txt variant="small" numberOfLines={2}>
              {e.aac_label ?? "—"}
            </Txt>
            <Txt variant="caption" tone="muted" numberOfLines={2}>
              {e.title_label ?? e.permit_number}
            </Txt>
          </>
        ),
      },
      { key: "trees", title: w.treesCol, width: 122, sortValue: (e) => e.line_count ?? 0, render: treeLines },
      { key: "state", title: w.state, width: 136, sortValue: (e) => STATES.indexOf(STATE_OF[e.status]), render: stateLines },
    ];
    return (
      <View style={s.screen} testID="declarations-screen">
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
            <View style={[s.side, wide && s.sideWide, pinned.style]} onLayout={pinned.onLayout}>
              <FilterRegister title={w.titleType} options={typeOptions} />
            </View>
            <View style={s.main}>
              {role}
              <SectionHead
                title={[type && w.types[type], state && w.states[state]].filter(Boolean).join(" · ") || w.all}
                action={type || state || q ? t.inbox.clear : undefined}
                onAction={clear}
                testID="declaration-clear"
              />
              {search}
              {status}
              {shown.length ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP, stuck: folded }}
                  testID="declarations-table"
                  rows={shown}
                  rowKey={(e) => String(e.id)}
                  rowTestID={(e) => `declaration-${e.id}`}
                  onRowPress={(e) => onOpen(e.id)}
                  initialSort={{ key: "state" }}
                  columns={columns}
                />
              ) : null}
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const rows = [...shown].sort((a, b) => STATES.indexOf(STATE_OF[a.status]) - STATES.indexOf(STATE_OF[b.status]));
  return (
    <View style={s.screen} testID="declarations-screen">
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {states}
        </View>
        {role}
        {search}
        {declarations.length ? <ChipStrip options={typeOptions} /> : null}
        {status}
        {rows.length ? (
          <Card style={s.register}>
            {rows.map((e, i) => (
              <Pressable
                key={e.id}
                testID={`declaration-${e.id}`}
                onPress={() => onOpen(e.id)}
                accessibilityRole="button"
                style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
              >
                {seal}
                <View style={[s.flex, s.rowText]}>
                  <Txt variant="small" bold>
                    {w.number(e.id)}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[e.org_name, e.aac_label].filter(Boolean).join(" · ")}
                  </Txt>
                  {treeLines(e)}
                  {stateLines(e)}
                </View>
                <ChevronRight size={16} color={theme.c.muted} />
              </Pressable>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}
