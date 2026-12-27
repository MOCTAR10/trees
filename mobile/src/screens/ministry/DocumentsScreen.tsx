import { Axe, Building2, ChevronRight, HeartHandshake, LucideIcon, Map as MapIcon, Package, ScrollText, Search } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { DocScopeType, DocumentEntry, getDocumentsRegister } from "../../api/client";
import { frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import FilterPanel, { ActiveFilters, activeFilters } from "./FilterPanel";
import { BandCells, ChipStrip, Option } from "./filters";
import SectionHead from "./SectionHead";
import { daysSince } from "./shared";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold } from "./StickyBand";
import { daysUntil } from "./TitlesScreen";

const t = fr.ministry;
const d = t.documents;

type State = "verifier" | "conforme" | "corriger" | "expire";
const STATES: State[] = ["verifier", "conforme", "corriger", "expire"];
const SCOPES: DocScopeType[] = ["company", "title", "ufa", "aac", "product", "social"];
const SCOPE_ICON: Record<DocScopeType, LucideIcon> = {
  company: Building2,
  title: ScrollText,
  ufa: MapIcon,
  aac: Axe,
  product: Package,
  social: HeartHandshake,
};
/** A document is announced as ending soon from this many days before. */
const SOON = 90;

/** Who has to act: the Ministry, nobody, or the organisation. A provisional step that ended normally is in order. */
function stateOf(e: DocumentEntry): State {
  if (e.finished || e.status === "valide") return "conforme";
  if (e.status === "soumis") return "verifier";
  return e.status === "expire" ? "expire" : "corriger";
}

const about = (e: DocumentEntry) => [e.title_label, e.place_label].filter(Boolean).join(" · ") || (e.scope_type === "company" ? null : d.scopes[e.scope_type]);

export interface DocumentFilters {
  scope: DocScopeType | null;
  state: State | null;
}
export const NO_DOCUMENT_FILTER: DocumentFilters = { scope: null, state: null };

interface Props {
  onOpen: (id: number) => void;
  initialFilters?: DocumentFilters;
  onFilters?: (filters: DocumentFilters) => void;
}

/** National register of the documents filed by the organisations: what each one proves, until when, and its verification. */
export default function DocumentsScreen({ onOpen, initialFilters = NO_DOCUMENT_FILTER, onFilters }: Props) {
  const theme = useTheme();
  const s = useRegisterStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [documents, setDocuments] = useState<DocumentEntry[]>([]);
  const [filters, setLocalFilters] = useState<DocumentFilters>(initialFilters);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const setFilters = (next: DocumentFilters) => {
    setLocalFilters(next);
    onFilters?.(next);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setDocuments(await getDocumentsRegister());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { scope, state } = filters;
  const isScope = (e: DocumentEntry, f: DocumentFilters) => !f.scope || e.scope_type === f.scope;
  const isState = (e: DocumentEntry, f: DocumentFilters) => !f.state || stateOf(e) === f.state;
  const q = query.trim().toLowerCase();
  const found = q
    ? documents.filter((e) => [e.label, e.reference, e.org_name, e.title_label, e.place_label].some((v) => v?.toLowerCase().includes(q)))
    : documents;
  const shown = found.filter((e) => isScope(e, filters) && isState(e, filters));
  const forScope = found.filter((e) => isState(e, filters));
  const forState = found.filter((e) => isScope(e, filters));
  const ready = documents.length > 0 || (!loading && !error);

  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: Partial<DocumentFilters>) => () => {
    haptic("select");
    setFilters({ ...filters, ...next });
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };
  const clear = () => {
    setFilters(NO_DOCUMENT_FILTER);
    setQuery("");
  };

  const scopeOptions: Option[] = [
    { key: "all", testID: "document-scope-all", label: d.allScopes, count: forScope.length, on: !scope, onPress: pick({ scope: null }) },
    ...SCOPES.map((key) => ({
      key,
      testID: `document-scope-${key}`,
      label: d.scopes[key],
      count: forScope.filter((e) => e.scope_type === key).length,
      on: scope === key,
      onPress: pick({ scope: scope === key ? null : key }),
    })),
  ];

  const onBand: Record<State, string> = {
    verifier: theme.c.goldBright,
    conforme: theme.c.okOnForest,
    corriger: theme.c.onForestMuted,
    expire: theme.c.riskOnForest,
  };
  const orgs = new Set(documents.map((e) => e.org_id).filter((id) => id != null)).size;

  const summary = (
    <View style={[s.count, desktop && s.flex]}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
        testID="document-total"
      >
        {ready ? String(documents.length) : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {d.registered(ready ? documents.length : 2)}
        </Txt>
        {!folded && orgs ? (
          <Txt variant="small" style={s.soft}>
            {d.byOrgs(orgs)}
          </Txt>
        ) : null}
      </View>
    </View>
  );
  const states = (
    <BandCells
      title={d.state}
      folded={folded}
      ready={ready}
      selected={state}
      onSelect={(key) => pick({ state: state === key ? null : key })()}
      cells={STATES.map((key) => ({
        key,
        testID: `document-state-${key}`,
        label: d.states[key],
        count: forState.filter((e) => stateOf(e) === key).length,
        color: onBand[key],
      }))}
    />
  );

  const search = (
    <View style={s.search}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="document-search"
        style={s.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder={d.search}
        accessibilityLabel={d.search}
        placeholderTextColor={theme.c.muted}
        autoCapitalize="none"
      />
    </View>
  );

  const seal = (e: DocumentEntry) => {
    const Icon = SCOPE_ICON[e.scope_type];
    return (
      <View style={s.seal}>
        <Icon size={19} color={theme.c.goldBright} strokeWidth={1.6} />
      </View>
    );
  };
  const stateLines = (e: DocumentEntry) => {
    const color = e.finished
      ? theme.c.muted
      : { valide: theme.c.ok, soumis: theme.c.gold, complement: theme.c.warn, rejete: theme.c.risk, expire: theme.c.risk }[e.status];
    const tone = e.finished ? "muted" : e.status === "valide" ? "ok" : e.status === "rejete" || e.status === "expire" ? "risk" : "ink";
    return (
      <View style={s.lines}>
        <View style={s.line}>
          <View style={[s.dot, { backgroundColor: color }]} />
          <Txt variant={desktop ? "small" : "caption"} tone={tone}>
            {e.finished ? d.finished : d.stateOne[e.status]}
          </Txt>
        </View>
        {e.has_file ? null : (
          <Txt variant="caption" tone="warn">
            {d.noFile}
          </Txt>
        )}
      </View>
    );
  };
  /** How long a document has been waiting for the Ministry. */
  const wait = (e: DocumentEntry) => (e.status === "soumis" ? daysSince(e.created_at) : null);
  const waitLine = (e: DocumentEntry) => {
    const days = wait(e);
    return days == null ? null : (
      <Txt variant="caption" tone={days >= 7 ? "risk" : "muted"}>
        {t.waitDays(days)}
      </Txt>
    );
  };
  const ends = (e: DocumentEntry) => {
    if (!e.expires_at) return null;
    const left = daysUntil(e.expires_at);
    const late = left < 0 && !e.finished;
    return { date: frDate(e.expires_at), note: late ? d.overdue : left >= 0 && left <= SOON ? t.titles.daysLeft(left) : null, late };
  };

  const status =
    loading && documents.length === 0 ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
    ) : shown.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="document-empty">
          {documents.length === 0 ? d.none : d.noMatch}
        </Txt>
        {scope || state || q ? (
          <Button testID="empty-clear" label={t.panel.clear} variant="secondary" compact onPress={clear} style={{ alignSelf: "flex-start" }} />
        ) : null}
      </Card>
    ) : null;

  const refresh = <RefreshControl refreshing={loading && documents.length > 0} onRefresh={() => void load()} />;

  const active = activeFilters(
    ["scope", scope && d.scopes[scope], pick({ scope: null })],
    ["state", state && d.states[state], pick({ state: null })],
  );

  if (desktop) {
    const columns: TableColumn<DocumentEntry>[] = [
      {
        key: "document",
        title: d.document,
        flex: 2.6,
        sortValue: (e) => e.label,
        render: (e) => (
          <View style={s.nameCell}>
            {seal(e)}
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={3}>
                {e.label}
              </Txt>
              {e.reference ? (
                <Txt variant="caption" tone="muted" numberOfLines={1}>
                  {e.reference}
                </Txt>
              ) : null}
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
            {about(e) ? (
              <Txt variant="caption" tone="muted" numberOfLines={2}>
                {about(e)}
              </Txt>
            ) : null}
          </>
        ),
      },
      {
        key: "filed",
        title: d.filed,
        width: 104,
        sortValue: (e) => e.created_at,
        render: (e) => (
          <>
            <Txt variant="small" numeric>
              {frDate(e.created_at)}
            </Txt>
            {waitLine(e)}
          </>
        ),
      },
      {
        key: "ends",
        title: d.ends,
        width: 124,
        sortValue: (e) => e.expires_at,
        render: (e) => {
          const end = ends(e);
          return end ? (
            <>
              <Txt variant="small" numeric tone={end.late ? "risk" : e.finished ? "muted" : "ink"}>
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
      {
        key: "state",
        title: d.state,
        width: wide ? 180 : 156,
        sortValue: (e) => STATES.indexOf(stateOf(e)),
        render: (e) => (
          <>
            {stateLines(e)}
            {wide ? null : waitLine(e)}
          </>
        ),
      },
    ];
    return (
      <View style={s.screen} testID="documents-screen">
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
            <FilterPanel sections={[{ title: d.scope, options: scopeOptions }]} />
            <View style={s.main}>
              <SectionHead
                title={scope || state || q ? t.panel.results(shown.length) : d.all}
                action={active.length + (q ? 1 : 0) > 1 ? t.panel.clear : undefined}
                onAction={clear}
                testID="document-clear"
              >
                {active.length ? <ActiveFilters filters={active} /> : null}
              </SectionHead>
              {search}
              {status}
              {shown.length ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP, stuck: folded }}
                  testID="documents-table"
                  rows={shown}
                  rowKey={(e) => String(e.id)}
                  rowTestID={(e) => `document-${e.id}`}
                  onRowPress={(e) => onOpen(e.id)}
                  initialSort={{ key: "state" }}
                  columns={wide ? columns : columns.filter((c) => c.key !== "filed")}
                />
              ) : null}
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={s.screen} testID="documents-screen">
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {states}
        </View>
        {search}
        {documents.length ? <ChipStrip options={scopeOptions} /> : null}
        {status}
        {shown.length ? (
          <Card style={s.register}>
            {shown.map((e, i) => {
              const end = ends(e);
              const days = wait(e);
              return (
                <Pressable
                  key={e.id}
                  testID={`document-${e.id}`}
                  onPress={() => onOpen(e.id)}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
                >
                  {seal(e)}
                  <View style={[s.flex, s.rowText]}>
                    <Txt variant="small" bold>
                      {e.label}
                    </Txt>
                    <Txt variant="caption" tone="muted">
                      {[e.org_name, about(e)].filter(Boolean).join(" · ")}
                    </Txt>
                    {stateLines(e)}
                    <Txt variant="caption" tone={end?.late ? "risk" : "muted"}>
                      {[
                        days != null ? `${d.filed} ${frDate(e.created_at)}, ${t.waitDays(days)}` : null,
                        end && `${d.ends} ${end.date}${end.note ? `, ${end.note}` : ""}`,
                      ]
                        .filter(Boolean)
                        .join(" · ") || `${d.filed} ${frDate(e.created_at)}`}
                    </Txt>
                  </View>
                  <ChevronRight size={16} color={theme.c.muted} />
                </Pressable>
              );
            })}
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Styles of a national register: band, side filter, search and rows. */
export const useRegisterStyles = makeStyles((th) => ({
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
  note: { flexDirection: "row", alignItems: "flex-start", gap: th.space.md, padding: th.space.lg, borderRadius: th.radius.md },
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
