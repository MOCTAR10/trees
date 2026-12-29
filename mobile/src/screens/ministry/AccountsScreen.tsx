import { ChevronRight, Search, UserPlus } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { AdminUser, getMe, getOrganisationDirectory, listUsers, OrganisationEntry, Role } from "../../api/client";
import OrgBackfill from "../../components/OrgBackfill";
import { frDate } from "../../design/format";
import { DataTable, TableColumn, useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { normalize } from "../../utils/text";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import AccountSheet from "./AccountSheet";
import CreateAccount from "./CreateAccount";
import FilterPanel, { ActiveFilters, activeFilters } from "./FilterPanel";
import { BandCells, ChipStrip, Option } from "./filters";
import OrgSeal from "./OrgSeal";
import SectionHead from "./SectionHead";
import StickyBand, { CONTENT_TOP, PIN_TOP, THIN_SCROLL, useBandFold } from "./StickyBand";

const t = fr.ministry;
const u = t.users;

type State = "active" | "link" | "off";
const STATES: State[] = ["active", "link", "off"];
const ROLES: Role[] = ["operator", "company", "admin"];
function stateOf(a: AdminUser): State {
  return !a.is_active ? "off" : a.role !== "admin" && a.organization_id == null ? "link" : "active";
}

const orgOf = (a: AdminUser) => (a.role === "admin" ? u.ministry : (a.organization_name ?? u.noOrg));

interface Filters {
  role: Role | null;
  state: State | null;
}

/** Every login of the application: who holds it, for which organisation, and whether it is open. */
export default function AccountsScreen({ onOpenOrganisation }: { onOpenOrganisation?: (id: number) => void }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const wide = width >= 1240;
  const { folded, onScroll } = useBandFold();
  const page = useRef<ScrollView>(null);
  useDesktopBleed();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [orgs, setOrgs] = useState<OrganisationEntry[]>([]);
  const [me, setMe] = useState<number | null>(null);
  const [filters, setFilters] = useState<Filters>({ role: null, state: null });
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [rows, directory, self] = await Promise.all([listUsers(), getOrganisationDirectory().catch(() => []), getMe().catch(() => null)]);
      setUsers(rows);
      setOrgs(directory);
      setMe(self?.id ?? null);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { role, state } = filters;
  const isRole = (a: AdminUser, f: Filters) => !f.role || a.role === f.role;
  const isState = (a: AdminUser, f: Filters) => !f.state || stateOf(a) === f.state;
  const q = normalize(query.trim());
  const found = q ? users.filter((a) => [a.display_name, a.email, a.matricule, orgOf(a)].some((v) => v && normalize(v).includes(q))) : users;
  const shown = found.filter((a) => isRole(a, filters) && isState(a, filters));
  const forRole = found.filter((a) => isState(a, filters));
  const forState = found.filter((a) => isRole(a, filters));
  const ready = users.length > 0 || (!loading && !error);

  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: Partial<Filters>) => () => {
    haptic("select");
    setFilters({ ...filters, ...next });
    if (desktop && folded) page.current?.scrollTo({ y: CONTENT_TOP, animated: true });
  };
  const clear = () => {
    setFilters({ role: null, state: null });
    setQuery("");
  };

  const roleOptions: Option[] = [
    { key: "all", testID: "account-role-all", label: u.allRoles, count: forRole.length, on: !role, onPress: pick({ role: null }) },
    ...ROLES.map((key) => ({
      key,
      testID: `account-role-${key}`,
      label: u.roles[key],
      count: forRole.filter((a) => a.role === key).length,
      on: role === key,
      onPress: pick({ role: role === key ? null : key }),
    })),
  ];

  const onBand: Record<State, string> = { active: theme.c.okOnForest, link: theme.c.goldBright, off: theme.c.riskOnForest };
  const onPage: Record<State, string> = { active: theme.c.ok, link: theme.c.gold, off: theme.c.risk };
  const count = (key: Role) => users.filter((a) => a.role === key).length;

  const summary = (
    <View style={[s.count, desktop && s.flex]}>
      <Txt
        variant="hero"
        numeric
        style={[s.white, s.figure, desktop && s.figureDesktop, desktop && motion("font-size, line-height", 260), folded && s.figureFolded]}
        testID="account-total"
      >
        {ready ? String(users.length) : "–"}
      </Txt>
      <View style={s.flex}>
        <Txt variant={desktop && !folded ? "title" : "heading"} tone="onForest" accessibilityRole="header">
          {u.registered(ready ? users.length : 2)}
        </Txt>
        {!folded && users.length ? (
          <Txt variant="small" style={s.soft}>
            {u.split(count("operator"), count("company"), count("admin"))}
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
        testID: `account-state-${key}`,
        label: u.states[key],
        count: forState.filter((a) => stateOf(a) === key).length,
        color: onBand[key],
      }))}
    />
  );

  const search = (
    <View style={[s.search, desktop && s.flex]}>
      <Search size={18} color={theme.c.muted} strokeWidth={1.8} />
      <TextInput
        testID="account-search"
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
    <Button
      testID="account-new"
      label={u.add}
      compact
      onPress={() => setCreating(true)}
      icon={<UserPlus size={16} color={theme.c.onOlive} />}
      style={s.add}
    />
  );
  const stateLine = (a: AdminUser) => {
    const key = stateOf(a);
    return (
      <View style={s.line}>
        <View style={[s.dot, { backgroundColor: onPage[key] }]} />
        <Txt variant={desktop ? "small" : "caption"} bold={key === "off"} tone={key === "off" ? "risk" : key === "active" ? "ok" : "ink"}>
          {u.stateOne[key]}
        </Txt>
      </View>
    );
  };

  const status =
    loading && users.length === 0 ? (
      <ActivityIndicator color={theme.c.olive} />
    ) : error ? (
      <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
    ) : shown.length === 0 ? (
      <Card style={s.empty}>
        <Txt tone="muted" testID="account-empty">
          {users.length === 0 ? u.none : u.noMatch}
        </Txt>
        {role || state || q ? (
          <Button testID="empty-clear" label={t.panel.clear} variant="secondary" compact onPress={clear} style={{ alignSelf: "flex-start" }} />
        ) : null}
      </Card>
    ) : null;
  const legacy = users.some((a) => a.role === "company" && stateOf(a) === "link") ? <OrgBackfill onBackfilled={() => void load()} /> : null;

  const refresh = <RefreshControl refreshing={loading && users.length > 0} onRefresh={() => void load()} />;
  const opened = users.find((a) => a.id === openId);
  const dialogs = (
    <>
      <CreateAccount visible={creating} orgs={orgs} onClose={() => setCreating(false)} onDone={() => void load()} />
      {opened ? (
        <AccountSheet
          user={opened}
          self={opened.id === me}
          orgs={orgs}
          onClose={() => setOpenId(null)}
          onChanged={() => void load()}
          onOpenOrganisation={onOpenOrganisation}
        />
      ) : null}
    </>
  );

  const active = activeFilters(
    ["role", role && u.roles[role], pick({ role: null })],
    ["state", state && u.states[state], pick({ state: null })],
  );

  if (desktop) {
    const columns: TableColumn<AdminUser>[] = [
      {
        key: "name",
        title: u.name,
        flex: 2.2,
        sortValue: (a) => a.display_name,
        render: (a) => (
          <View style={s.nameCell}>
            <OrgSeal name={a.display_name} />
            <View style={s.flex}>
              <Txt variant="small" bold numberOfLines={1}>
                {a.display_name}
              </Txt>
              <Txt variant="caption" tone="muted" numberOfLines={1}>
                {a.email}
              </Txt>
            </View>
          </View>
        ),
      },
      {
        key: "org",
        title: t.cols.org,
        flex: 1.7,
        sortValue: (a) => (stateOf(a) === "link" ? null : orgOf(a)),
        render: (a) => (
          <Txt variant="small" tone={a.role !== "admin" && a.organization_id == null ? "muted" : "ink"} numberOfLines={2}>
            {orgOf(a)}
          </Txt>
        ),
      },
      {
        key: "role",
        title: u.role,
        width: wide ? 160 : 130,
        sortValue: (a) => u.roles[a.role],
        render: (a) => (
          <>
            <Txt variant="small">{u.roles[a.role]}</Txt>
            {a.matricule ? (
              <Txt variant="caption" tone="muted" numberOfLines={1}>
                {a.matricule}
              </Txt>
            ) : null}
          </>
        ),
      },
      {
        key: "login",
        title: u.lastLogin,
        width: wide ? 150 : 120,
        sortValue: (a) => a.last_login_at ?? null,
        render: (a) => (
          <Txt variant="small" numeric={!!a.last_login_at} tone={a.last_login_at ? "ink" : "muted"}>
            {a.last_login_at ? frDate(a.last_login_at) : u.neverIn}
          </Txt>
        ),
      },
      { key: "state", title: u.state, width: 120, sortValue: (a) => STATES.indexOf(stateOf(a)), render: stateLine },
    ];
    return (
      <View style={s.screen} testID="accounts-screen">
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
            <FilterPanel sections={[{ title: u.role, options: roleOptions }]} />
            <View style={s.main}>
              <SectionHead
                title={role || state || q ? t.panel.results(shown.length) : u.all}
                action={active.length + (q ? 1 : 0) > 1 ? t.panel.clear : undefined}
                onAction={clear}
                testID="account-clear"
              >
                {active.length ? <ActiveFilters filters={active} /> : null}
              </SectionHead>
              <View style={s.tools}>
                {search}
                {add}
              </View>
              {legacy}
              {status}
              {shown.length ? (
                <DataTable
                  official
                  pinHead={{ top: PIN_TOP, stuck: folded }}
                  testID="users-table"
                  rows={shown}
                  rowKey={(a) => String(a.id)}
                  rowTestID={(a) => `account-${a.id}`}
                  onRowPress={(a) => setOpenId(a.id)}
                  initialSort={{ key: "name" }}
                  columns={columns}
                />
              ) : null}
            </View>
          </View>
        </ScrollView>
        {dialogs}
      </View>
    );
  }

  return (
    <View style={s.screen} testID="accounts-screen">
      <ScrollView contentContainerStyle={s.content} refreshControl={refresh} keyboardShouldPersistTaps="handled">
        <View style={s.bandCard}>
          {summary}
          {states}
        </View>
        {search}
        {users.length ? <ChipStrip options={roleOptions} /> : null}
        {legacy}
        {status}
        {shown.length ? (
          <Card style={s.register}>
            {shown.map((a, i) => (
              <Pressable
                key={a.id}
                testID={`account-${a.id}`}
                onPress={() => setOpenId(a.id)}
                accessibilityRole="button"
                style={({ pressed }) => [s.row, i > 0 && s.rule, pressed && s.pressed]}
              >
                <OrgSeal name={a.display_name} />
                <View style={[s.flex, s.rowText]}>
                  <Txt variant="small" bold>
                    {a.display_name}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {a.role === "admin" ? u.ministry : `${u.roles[a.role]} · ${orgOf(a)}`}
                  </Txt>
                  {stateLine(a)}
                </View>
                <ChevronRight size={16} color={theme.c.muted} />
              </Pressable>
            ))}
          </Card>
        ) : null}
        {add}
      </ScrollView>
      {dialogs}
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
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  empty: { padding: th.space.xl, borderRadius: th.radius.md },
  register: { padding: 0, gap: 0, borderRadius: th.radius.md, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.md },
  rowText: { gap: 3 },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  pressed: { opacity: 0.7 },
}));
