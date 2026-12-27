import { Building2, ChevronRight, Factory, Layers, LucideIcon, Plus, Search, Ship, TreePine, Trees, Users } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import {
  createOrganisation,
  getOrganisationDirectory,
  getProvinces,
  listOrgProfiles,
  OrganisationEntry,
  OrgProfileDefinition,
  ProvinceSummary,
} from "../../api/client";
import { DataTable, TableColumn, useDesktop, useDesktopBleed, useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import FilterPanel, { ActiveChoice, ActiveFilters, activeFilters } from "./FilterPanel";
import { BandCells, ChipStrip, FilterStrip, Option, STRIP_HEIGHT, toggle } from "./filters";
import OrgSeal from "./OrgSeal";
import SectionHead from "./SectionHead";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold } from "./StickyBand";

const t = fr.ministry;
const NO_PROFILE = "none";

type State = "fix" | "check" | "ok";
const STATES: State[] = ["fix", "check", "ok"];

function stateOf(o: OrganisationEntry): State {
  return o.documents_missing || o.taxes_overdue ? "fix" : o.documents_pending ? "check" : "ok";
}

const PROFILE_ICON: Record<string, LucideIcon> = {
  exploitant_forestier: TreePine,
  transformateur: Factory,
  integre: Trees,
  negoce_export: Ship,
  foret_communautaire: Users,
};
const profileIcon = (code: string): LucideIcon => PROFILE_ICON[code] ?? Layers;

interface Filters {
  profile: string | null;
  provinces: string[];
  state: State | null;
}

interface Props {
  initialProvince?: string | null;
  onOpen: (org: OrganisationEntry) => void;
}

/** Legal entities (companies, communities) by state of compliance, profile and province. */
export default function OrganisationsScreen({ initialProvince, onOpen }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [orgs, setOrgs] = useState<OrganisationEntry[]>([]);
  const [provinces, setProvinces] = useState<ProvinceSummary[]>([]);
  const [profiles, setProfiles] = useState<OrgProfileDefinition[]>([]);
  const [filters, setFilters] = useState<Filters>({ profile: null, provinces: initialProvince ? [initialProvince] : [], state: null });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setFilters((f) => ({ ...f, provinces: initialProvince ? [initialProvince] : [] }));
  }, [initialProvince]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [rows, provs, profs] = await Promise.all([
        getOrganisationDirectory(),
        getProvinces().catch(() => []),
        listOrgProfiles().catch(() => []),
      ]);
      setOrgs(rows);
      setProvinces(provs);
      setProfiles(profs);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { profile, provinces: picked, state } = filters;
  const provinceName = (code: string) => provinces.find((p) => p.code === code)?.name ?? code;
  const profileOf = (o: OrganisationEntry) => o.profile_code ?? NO_PROFILE;
  const profileText = (o: OrganisationEntry) => o.profile_label ?? t.orgTypeOne[o.org_type];
  const provinceText = (o: OrganisationEntry) => (o.provinces.length ? o.provinces.map(provinceName).join(", ") : t.noProvince);

  const isProfile = (o: OrganisationEntry, f: Filters) => !f.profile || profileOf(o) === f.profile;
  const isProvince = (o: OrganisationEntry, f: Filters) => !f.provinces.length || o.provinces.some((code) => f.provinces.includes(code));
  const isState = (o: OrganisationEntry, f: Filters) => !f.state || stateOf(o) === f.state;
  const q = query.trim().toLowerCase();
  const found = q ? orgs.filter((o) => o.name.toLowerCase().includes(q)) : orgs;
  const shown = found.filter((o) => isProfile(o, filters) && isProvince(o, filters) && isState(o, filters));
  const forProfile = found.filter((o) => isProvince(o, filters) && isState(o, filters));
  const forProvince = found.filter((o) => isProfile(o, filters) && isState(o, filters));
  const forState = found.filter((o) => isProfile(o, filters) && isProvince(o, filters));

  const ready = orgs.length > 0 || (!loading && !error);
  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: Partial<Filters>) => () => {
    haptic("select");
    setFilters({ ...filters, ...next });
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };
  const clear = () => {
    setFilters({ profile: null, provinces: [], state: null });
    setQuery("");
  };

  const profileLabels = new Map(profiles.map((p) => [p.code, p.label]));
  orgs.forEach((o) => {
    if (!profileLabels.has(profileOf(o))) profileLabels.set(profileOf(o), o.profile_label ?? t.orgs.noProfile);
  });
  const profileOptions: Option[] = [
    { key: "all", testID: "org-profile-all", label: t.orgs.allProfiles, count: forProfile.length, on: !profile, onPress: pick({ profile: null }) },
    ...[...profileLabels]
      .filter(([code]) => desktop || orgs.some((o) => profileOf(o) === code))
      .map(([code, label]) => ({
        key: code,
        testID: `org-profile-${code}`,
        label,
        count: forProfile.filter((o) => profileOf(o) === code).length,
        on: profile === code,
        onPress: pick({ profile: profile === code ? null : code }),
      })),
  ];
  const provinceOptions: Option[] = [
    { key: "all", testID: "org-province-all", label: desktop ? t.inbox.everywhere : t.allProvinces, count: forProvince.length, on: !picked.length, onPress: pick({ provinces: [] }) },
    ...provinces
      .filter((p) => desktop || picked.includes(p.code) || orgs.some((o) => o.provinces.includes(p.code)))
      .map((p) => ({
        key: p.code,
        testID: `org-province-${p.code}`,
        label: p.name,
        count: forProvince.filter((o) => o.provinces.includes(p.code)).length,
        on: picked.includes(p.code),
        onPress: pick({ provinces: toggle(picked, p.code) }),
      })),
  ];
  const pinProvinces = provinceOptions.length > 1;

  const onBand: Record<State, string> = { fix: theme.c.riskOnForest, check: theme.c.goldBright, ok: theme.c.okOnForest };
  const surface = orgs.reduce((sum, o) => sum + o.surface_ha, 0);

  const summary = (
    <View style={desktop ? s.flex : null}>
      <View style={s.count}>
        <Txt
          variant="hero"
          numeric
          style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
          testID="org-total"
        >
          {ready ? String(orgs.length) : "–"}
        </Txt>
        <View style={s.flex}>
          <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
            {t.orgs.registered(orgs.length)}
          </Txt>
          {!folded && surface ? (
            <Txt variant="small" style={s.soft}>
              {t.orgs.granted(t.surface(surface))}
            </Txt>
          ) : null}
        </View>
      </View>
    </View>
  );
  const states = (
    <BandCells
      title={t.cols.state}
      folded={folded}
      ready={ready}
      selected={state}
      onSelect={(key) => pick({ state: state === key ? null : key })()}
      cells={STATES.map((key) => ({
        key,
        testID: `org-state-${key}`,
        label: t.orgs.states[key],
        count: forState.filter((o) => stateOf(o) === key).length,
        color: onBand[key],
      }))}
    />
  );

  const search = (
    <View style={[s.search, desktop && s.flex]}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="org-search"
        style={s.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder={t.search}
        accessibilityLabel={t.search}
        placeholderTextColor={theme.c.muted}
      />
    </View>
  );
  const add = (
    <Button
      testID="org-new"
      label={t.newOrg}
      compact
      onPress={() => setCreating(true)}
      icon={<Plus size={16} color={theme.c.onOlive} />}
      style={s.add}
    />
  );

  const stateLines = (o: OrganisationEntry) => {
    const lines: { color: string; text: string; tone: "risk" | "ink" | "ok" }[] = [];
    if (o.taxes_overdue) lines.push({ color: theme.c.risk, text: t.taxesOverdue(o.taxes_overdue), tone: "risk" });
    if (o.documents_missing) lines.push({ color: theme.c.risk, text: t.orgs.docsToFix(o.documents_missing), tone: "risk" });
    if (o.documents_pending) lines.push({ color: theme.c.gold, text: t.docsPending(o.documents_pending), tone: "ink" });
    if (!lines.length) lines.push({ color: theme.c.ok, text: t.upToDate, tone: "ok" });
    return (
      <View style={s.lines}>
        {lines.map(({ color, text, tone }) => (
          <View key={text} style={s.line}>
            <View style={[s.dot, { backgroundColor: color }]} />
            <Txt variant={desktop ? "small" : "caption"} bold={tone === "risk"} tone={tone}>
              {text}
            </Txt>
          </View>
        ))}
      </View>
    );
  };

  const status =
    loading && orgs.length === 0 ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
    ) : shown.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="org-empty">
          {orgs.length === 0 ? t.orgs.none : t.orgs.noMatch}
        </Txt>
        {profile || picked.length || state || q ? (
          <Button testID="empty-clear" label={t.panel.clear} variant="secondary" compact onPress={clear} style={{ alignSelf: "flex-start" }} />
        ) : null}
      </Card>
    ) : null;

  const refresh = <RefreshControl refreshing={loading && orgs.length > 0} onRefresh={() => void load()} />;
  const dialog = <CreateOrganisation visible={creating} onClose={() => setCreating(false)} onCreated={() => void load()} />;

  const active = activeFilters(
    ["profile", profile && profileLabels.get(profile), pick({ profile: null })],
    ...provinces
      .filter((p) => picked.includes(p.code))
      .map((p): ActiveChoice => [`province-${p.code}`, p.name, pick({ provinces: toggle(picked, p.code) })]),
    ["state", state && t.orgs.states[state], pick({ state: null })],
  );

  if (desktop) {
    const columns: TableColumn<OrganisationEntry>[] = [
      {
        key: "name",
        title: t.cols.org,
        flex: 2.6,
        sortValue: (o) => o.name,
        render: (o) => (
          <View style={s.nameCell}>
            <OrgSeal name={o.name} />
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={2}>
                {o.name}
              </Txt>
              <Txt variant="caption" tone="muted" numberOfLines={1}>
                {profileText(o)}
              </Txt>
            </View>
          </View>
        ),
      },
      {
        key: "province",
        title: t.cols.province,
        flex: 1.2,
        sortValue: (o) => (o.provinces.length ? provinceText(o) : null),
        render: (o) => (
          <Txt variant="small" tone={o.provinces.length ? "ink" : "muted"} numberOfLines={2}>
            {o.provinces.length ? provinceText(o) : "—"}
          </Txt>
        ),
      },
      {
        key: "surface",
        title: t.orgs.surface,
        width: wide ? 130 : 100,
        sortValue: (o) => o.surface_ha,
        render: (o) => (
          <>
            <Txt variant="small" numeric tone={o.surface_ha ? "ink" : "muted"}>
              {o.surface_ha ? t.surface(o.surface_ha) : "—"}
            </Txt>
            <Txt variant="caption" tone="muted">
              {o.titles ? t.titlesCount(o.titles) : t.orgs.noTitle}
            </Txt>
          </>
        ),
      },
      {
        key: "state",
        title: t.cols.state,
        width: wide ? 220 : 172,
        sortValue: (o) => STATES.indexOf(stateOf(o)) * 1000 - o.documents_missing - o.taxes_overdue,
        render: stateLines,
      },
    ];
    return (
      <View style={s.screen} testID="organisations-screen">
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
            <FilterPanel sections={[{ title: t.orgProfile, options: profileOptions }]} />
            <View style={s.main}>
              <SectionHead
                title={profile || picked.length || state || q ? t.panel.results(shown.length) : t.orgs.all}
                action={active.length + (q ? 1 : 0) > 1 ? t.panel.clear : undefined}
                onAction={clear}
                testID="org-clear"
              >
                {active.length ? <ActiveFilters filters={active} /> : null}
              </SectionHead>
              <View style={s.tools}>
                {search}
                {add}
              </View>
              {pinProvinces ? <FilterStrip title={t.cols.province} options={provinceOptions} stuck={folded} testID="org-provinces" /> : null}
              {status}
              {shown.length ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP + (pinProvinces ? STRIP_HEIGHT : 0), stuck: folded }}
                  testID="org-table"
                  rows={shown}
                  rowKey={(o) => String(o.id)}
                  rowTestID={(o) => `org-${o.id}`}
                  onRowPress={onOpen}
                  initialSort={{ key: "name" }}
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
    <View style={s.screen} testID="organisations-screen">
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {states}
        </View>
        {search}
        {orgs.length ? <ChipStrip options={profileOptions} /> : null}
        {orgs.length && pinProvinces ? <ChipStrip options={provinceOptions} /> : null}
        {status}
        {shown.length ? (
          <Card style={s.register}>
            {shown.map((o, i) => (
              <Pressable
                key={o.id}
                testID={`org-${o.id}`}
                onPress={() => onOpen(o)}
                accessibilityRole="button"
                style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
              >
                <OrgSeal name={o.name} />
                <View style={[s.flex, s.rowText]}>
                  <Txt variant="small" bold>
                    {o.name}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[profileText(o), o.surface_ha ? t.surface(o.surface_ha) : null, provinceText(o)].filter(Boolean).join(" · ")}
                  </Txt>
                  {stateLines(o)}
                </View>
                <ChevronRight size={16} color={theme.c.muted} />
              </Pressable>
            ))}
          </Card>
        ) : null}
        {add}
      </ScrollView>
      {dialog}
    </View>
  );
}

function CreateOrganisation({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: () => void }) {
  const theme = useTheme();
  const s = useStyles();
  const dialog = useDialog(640, "lg");
  const [profiles, setProfiles] = useState<OrgProfileDefinition[]>([]);
  const [name, setName] = useState("");
  const [profile, setProfile] = useState<string | null>(null);
  const [taxId, setTaxId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName("");
    setProfile(null);
    setTaxId("");
    setError(null);
    listOrgProfiles()
      .then(setProfiles)
      .catch(() => setProfiles([]));
  }, [visible]);

  const submit = async () => {
    if (!name.trim() || !profile) {
      setError(t.required);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createOrganisation({
        name: name.trim(),
        profile_code: profile,
        tax_id: taxId.trim() || null,
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.saveError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID="org-create">
          <View style={s.sheetHead}>
            <Building2 size={18} color={theme.c.olive} />
            <Txt variant="heading">{t.newOrg}</Txt>
          </View>
          <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
            <Txt variant="caption" tone="muted">
              {t.orgName}
            </Txt>
            <TextInput testID="org-create-name" style={s.input} value={name} onChangeText={setName} placeholderTextColor={theme.c.muted} />
            <Txt variant="caption" tone="muted">
              {t.orgProfile}
            </Txt>
            <View style={s.profiles} accessibilityRole="radiogroup" accessibilityLabel={t.orgProfile}>
              {profiles.map((p) => {
                const on = profile === p.code;
                const Icon = profileIcon(p.code);
                return (
                  <Pressable
                    key={p.code}
                    testID={`org-create-profile-${p.code}`}
                    onPress={() => setProfile(p.code)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={(state) => [s.profile, (state as { hovered?: boolean }).hovered && s.profileHover, on && s.profileOn]}
                  >
                    <Icon size={20} color={on ? theme.c.goldBright : theme.c.olive} strokeWidth={1.7} />
                    <View style={s.flex}>
                      <Txt variant="small" bold tone={on ? "onForest" : "ink"}>
                        {p.label}
                      </Txt>
                      {p.description ? (
                        <Txt variant="caption" tone="muted" style={on && s.soft}>
                          {p.description}
                        </Txt>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <Txt variant="caption" tone="muted">
              {t.taxId}
            </Txt>
            <TextInput testID="org-create-tax" style={s.input} value={taxId} onChangeText={setTaxId} placeholderTextColor={theme.c.muted} />
            {error ? (
              <Txt variant="small" tone="risk">
                {error}
              </Txt>
            ) : null}
          </ScrollView>
          <View style={s.actions}>
            <Button label={t.cancel} variant="secondary" onPress={onClose} style={s.flex} />
            <Button testID="org-create-submit" label={t.create} loading={busy} onPress={() => void submit()} style={s.flex} />
          </View>
        </View>
      </View>
    </Modal>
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
  lines: { gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  empty: { padding: th.space.xl, borderRadius: th.radius.md },
  register: { padding: 0, gap: 0, borderRadius: th.radius.md, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.md },
  rowText: { gap: 3 },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  pressed: { opacity: 0.7 },
  profiles: { gap: th.space.xs },
  profile: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    minHeight: 52,
    paddingHorizontal: th.space.md,
    paddingVertical: th.space.sm,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  profileHover: { borderColor: th.c.gold },
  profileOn: { backgroundColor: th.c.forest, borderColor: th.c.forest },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    maxHeight: "88%",
    backgroundColor: th.c.bg,
    borderTopLeftRadius: th.radius.xl,
    borderTopRightRadius: th.radius.xl,
    padding: th.space.lg,
    gap: th.space.md,
  },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  form: { gap: th.space.sm },
  input: {
    minHeight: 48,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface2,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 15,
    paddingHorizontal: th.space.md,
  },
  actions: { flexDirection: "row", gap: th.space.sm },
}));
