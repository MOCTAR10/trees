import { BadgeCheck, ChevronRight, Search, TreePine } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { Certification, CertScheme, listCertifications } from "../../api/client";
import { frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { motion } from "../../web/DesktopFrame";
import { useRegisterStyles } from "./DocumentsScreen";
import FilterPanel, { ActiveFilters, activeFilters } from "./FilterPanel";
import { BandCells, ChipStrip, Option } from "./filters";
import SectionHead from "./SectionHead";
import { daysSince } from "./shared";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold } from "./StickyBand";
import { daysUntil } from "./TitlesScreen";

const t = fr.ministry;
const c = t.certificates;

type State = "verifier" | "valable" | "ecarte" | "expire";
const STATES: State[] = ["verifier", "valable", "ecarte", "expire"];
const SCHEMES: CertScheme[] = ["FSC", "PAFC", "PEFC", "OLB", "LS", "TLV"];
/** A certificate is announced as ending soon from this many days before. */
const SOON = 90;

function stateOf(e: Certification): State {
  if (e.status === "soumis") return "verifier";
  if (e.status === "actif") return "valable";
  return e.status === "expire" ? "expire" : "ecarte";
}

const typeOf = (e: Certification) => fr.cert.type[e.cert_type] ?? e.cert_type;

/** Area under a valid sustainable management certificate; a title holding two certificates counts once. */
function certifiedArea(rows: Certification[]): number {
  const areas = new Map<string, number>();
  for (const e of rows) {
    if (e.status !== "actif" || e.cert_type !== "gestion_durable" || !e.surface_ha) continue;
    const key = e.title_id != null ? `title-${e.title_id}` : `certificate-${e.id}`;
    areas.set(key, Math.max(areas.get(key) ?? 0, e.surface_ha));
  }
  return [...areas.values()].reduce((sum, area) => sum + area, 0);
}

export interface CertificationFilters {
  scheme: CertScheme | null;
  state: State | null;
}
export const NO_CERTIFICATION_FILTER: CertificationFilters = { scheme: null, state: null };

interface Props {
  onOpen: (id: number) => void;
  initialFilters?: CertificationFilters;
  onFilters?: (filters: CertificationFilters) => void;
}

/** National register of third-party certificates: who is certified, against what, on which title, until when. */
export default function CertificationsScreen({ onOpen, initialFilters = NO_CERTIFICATION_FILTER, onFilters }: Props) {
  const theme = useTheme();
  const s = useRegisterStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [certificates, setCertificates] = useState<Certification[]>([]);
  const [filters, setLocalFilters] = useState<CertificationFilters>(initialFilters);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const setFilters = (next: CertificationFilters) => {
    setLocalFilters(next);
    onFilters?.(next);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setCertificates(await listCertifications());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { scheme, state } = filters;
  const isScheme = (e: Certification, f: CertificationFilters) => !f.scheme || e.scheme === f.scheme;
  const isState = (e: Certification, f: CertificationFilters) => !f.state || stateOf(e) === f.state;
  const q = query.trim().toLowerCase();
  const found = q
    ? certificates.filter((e) => [e.scheme, typeOf(e), e.certificate_ref, e.org_name, e.title_label].some((v) => v?.toLowerCase().includes(q)))
    : certificates;
  const shown = found.filter((e) => isScheme(e, filters) && isState(e, filters));
  const forScheme = found.filter((e) => isState(e, filters));
  const forState = found.filter((e) => isScheme(e, filters));
  const ready = certificates.length > 0 || (!loading && !error);

  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: Partial<CertificationFilters>) => () => {
    haptic("select");
    setFilters({ ...filters, ...next });
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };
  const clear = () => {
    setFilters(NO_CERTIFICATION_FILTER);
    setQuery("");
  };

  const schemeOptions: Option[] = [
    { key: "all", testID: "certificate-scheme-all", label: c.allSchemes, count: forScheme.length, on: !scheme, onPress: pick({ scheme: null }) },
    ...SCHEMES.map((key) => ({
      key,
      testID: `certificate-scheme-${key}`,
      label: key,
      count: forScheme.filter((e) => e.scheme === key).length,
      on: scheme === key,
      onPress: pick({ scheme: scheme === key ? null : key }),
    })),
  ];

  const onBand: Record<State, string> = {
    verifier: theme.c.goldBright,
    valable: theme.c.okOnForest,
    ecarte: theme.c.onForestMuted,
    expire: theme.c.riskOnForest,
  };
  const area = certifiedArea(certificates);

  const summary = (
    <View style={[s.count, desktop && s.flex]}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
        testID="certificate-total"
      >
        {ready ? String(certificates.length) : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {c.registered(ready ? certificates.length : 2)}
        </Txt>
        {!folded && area ? (
          <Txt variant="small" style={s.soft} testID="certificate-area">
            {c.area(t.surface(area))}
          </Txt>
        ) : null}
        {!folded ? (
          <Txt variant="small" style={s.soft} testID="certificate-optional">
            {c.optional}
          </Txt>
        ) : null}
      </View>
    </View>
  );
  const states = (
    <BandCells
      title={c.state}
      folded={folded}
      ready={ready}
      selected={state}
      onSelect={(key) => pick({ state: state === key ? null : key })()}
      cells={STATES.map((key) => ({
        key,
        testID: `certificate-state-${key}`,
        label: c.states[key],
        count: forState.filter((e) => stateOf(e) === key).length,
        color: onBand[key],
      }))}
    />
  );

  const search = (
    <View style={s.search}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="certificate-search"
        style={s.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder={c.search}
        accessibilityLabel={c.search}
        placeholderTextColor={theme.c.muted}
        autoCapitalize="none"
      />
    </View>
  );

  const seal = (e: Certification) => {
    const Icon = e.cert_type === "gestion_durable" ? TreePine : BadgeCheck;
    return (
      <View style={s.seal}>
        <Icon size={19} color={theme.c.goldBright} strokeWidth={1.6} />
      </View>
    );
  };
  const stateLines = (e: Certification) => {
    const color = { actif: theme.c.ok, soumis: theme.c.gold, suspendu: theme.c.warn, rejete: theme.c.risk, expire: theme.c.risk }[e.status];
    const tone = e.status === "actif" ? "ok" : e.status === "rejete" || e.status === "expire" ? "risk" : "ink";
    const days = e.status === "soumis" ? daysSince(e.created_at) : null;
    return (
      <View style={s.lines}>
        <View style={s.line}>
          <View style={[s.dot, { backgroundColor: color }]} />
          <Txt variant={desktop ? "small" : "caption"} tone={tone}>
            {c.stateOne[e.status]}
          </Txt>
        </View>
        {days != null ? (
          <Txt variant="caption" tone={days >= 7 ? "risk" : "muted"}>
            {t.waitDays(days)}
          </Txt>
        ) : null}
        {e.has_file === false ? (
          <Txt variant="caption" tone="warn">
            {t.documents.noFile}
          </Txt>
        ) : null}
      </View>
    );
  };
  const ends = (e: Certification) => {
    if (!e.valid_to) return null;
    const left = daysUntil(e.valid_to);
    return { date: frDate(e.valid_to), note: left < 0 ? t.documents.overdue : left <= SOON ? t.titles.daysLeft(left) : null, late: left < 0 };
  };

  const status =
    loading && certificates.length === 0 ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
    ) : shown.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="certificate-empty">
          {certificates.length === 0 ? c.none : c.noMatch}
        </Txt>
        {scheme || state || q ? (
          <Button testID="empty-clear" label={t.panel.clear} variant="secondary" compact onPress={clear} style={{ alignSelf: "flex-start" }} />
        ) : null}
      </Card>
    ) : null;

  const refresh = <RefreshControl refreshing={loading && certificates.length > 0} onRefresh={() => void load()} />;

  const active = activeFilters(
    ["scheme", scheme, pick({ scheme: null })],
    ["state", state && c.states[state], pick({ state: null })],
  );

  if (desktop) {
    const columns: TableColumn<Certification>[] = [
      {
        key: "certificate",
        title: c.certificate,
        flex: 2,
        sortValue: (e) => `${e.scheme} ${e.certificate_ref ?? ""}`,
        render: (e) => (
          <View style={s.nameCell}>
            {seal(e)}
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={2}>
                {`${e.scheme} · ${typeOf(e)}`}
              </Txt>
              {e.certificate_ref ? (
                <Txt variant="caption" tone="muted" numberOfLines={1}>
                  {e.certificate_ref}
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
            {e.title_label ? (
              <Txt variant="caption" tone="muted" numberOfLines={2}>
                {e.title_label}
              </Txt>
            ) : null}
          </>
        ),
      },
      {
        key: "surface",
        title: c.surface,
        width: 116,
        sortValue: (e) => e.surface_ha ?? 0,
        render: (e) => (
          <Txt variant="small" numeric tone={e.surface_ha ? "ink" : "muted"}>
            {e.surface_ha ? t.surface(e.surface_ha) : "—"}
          </Txt>
        ),
      },
      {
        key: "ends",
        title: t.documents.ends,
        width: 124,
        sortValue: (e) => e.valid_to,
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
      { key: "state", title: c.state, width: 156, sortValue: (e) => STATES.indexOf(stateOf(e)), render: stateLines },
    ];
    return (
      <View style={s.screen} testID="certifications-screen">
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
            <FilterPanel sections={[{ title: c.scheme, options: schemeOptions }]} />
            <View style={s.main}>
              <SectionHead
                title={scheme || state || q ? t.panel.results(shown.length) : c.all}
                action={active.length + (q ? 1 : 0) > 1 ? t.panel.clear : undefined}
                onAction={clear}
                testID="certificate-clear"
              >
                {active.length ? <ActiveFilters filters={active} /> : null}
              </SectionHead>
              {search}
              {status}
              {shown.length ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP, stuck: folded }}
                  testID="certificates-table"
                  rows={shown}
                  rowKey={(e) => String(e.id)}
                  rowTestID={(e) => `certificate-${e.id}`}
                  onRowPress={(e) => onOpen(e.id)}
                  initialSort={{ key: "state" }}
                  columns={wide ? columns : columns.filter((column) => column.key !== "surface")}
                />
              ) : null}
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const rows = [...shown].sort((a, b) => STATES.indexOf(stateOf(a)) - STATES.indexOf(stateOf(b)));
  return (
    <View style={s.screen} testID="certifications-screen">
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {states}
        </View>
        {search}
        {certificates.length ? <ChipStrip options={schemeOptions} /> : null}
        {status}
        {rows.length ? (
          <Card style={s.register}>
            {rows.map((e, i) => {
              const end = ends(e);
              return (
                <Pressable
                  key={e.id}
                  testID={`certificate-${e.id}`}
                  onPress={() => onOpen(e.id)}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
                >
                  {seal(e)}
                  <View style={[s.flex, s.rowText]}>
                    <Txt variant="small" bold>
                      {`${e.scheme} · ${typeOf(e)}`}
                    </Txt>
                    <Txt variant="caption" tone="muted">
                      {[e.org_name, e.title_label, e.surface_ha ? t.surface(e.surface_ha) : null].filter(Boolean).join(" · ")}
                    </Txt>
                    {stateLines(e)}
                    {end ? (
                      <Txt variant="caption" tone={end.late ? "risk" : "muted"}>
                        {[`${t.documents.ends} ${end.date}`, end.note].filter(Boolean).join(", ")}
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
    </View>
  );
}
