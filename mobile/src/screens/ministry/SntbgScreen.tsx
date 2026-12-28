import { Boxes, ChevronRight, Container, NotebookPen, Package } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { getSntbgFollowUp, getSntbgRecords, SntbgFollowUp, SntbgModule, SntbgRecord } from "../../api/client";
import { FieldCheckIcon } from "../../design/MinistryIcons";
import { frDate } from "../../design/format";
import { useDesktop } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Card, Pill, Txt } from "../../design/ui";
import { ForestTreeIcon, IconProps, LogTruckIcon, SawmillIcon, StumpIcon } from "../../design/WoodIcons";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { activeFilters } from "./FilterPanel";
import RecordSheet from "./RecordSheet";
import RegisterPage, { NameCell, TextCell } from "./RegisterPage";
import SntbgBridge from "./SntbgBridge";
import TreeSheet from "./TreeSheet";

const t = fr.sntbg;
const RISK = ["sans_autorisation", "ecart", "inconnu"];
const WARN = ["sans_reference"];
const GOOD = ["reference", "rapproche"];
const ICONS: Record<string, React.ComponentType<IconProps>> = {
  inventaire: ForestTreeIcon,
  abattage: StumpIcon,
  carnet_chantier: NotebookPen,
  transformation: SawmillIcon,
  transport: LogTruckIcon,
  stocks: Boxes,
  colisage: Package,
  empotage: Container,
  controle: FieldCheckIcon,
};

type Cell = "reference" | "sans" | "ecart";
const CELLS: Cell[] = ["reference", "sans", "ecart"];
const COUNT: Record<Cell, (m: SntbgModule) => number> = {
  reference: (m) => (m.referenced ? m.at_sntbg : 0),
  sans: (m) => m.without_ref,
  ecart: (m) => m.gaps + m.unlawful,
};

type Finding = { text: string; tone: "risk" | "warn" | "ok" | "muted" };

/** Where a module stands, in words; what calls for a decision comes first. */
function situation(m: SntbgModule, connected: boolean): Finding[] {
  const u = t.situation;
  const found: Finding[] = [];
  if (m.unlawful) found.push({ text: u.unlawful(m.unlawful), tone: "risk" });
  if (m.gaps) found.push({ text: u.gaps(m.gaps), tone: "risk" });
  if (m.without_ref) found.push({ text: u.withoutRef(m.without_ref), tone: "warn" });
  if (found.length) return found;
  if (m.referenced && m.followed) return [{ text: u.allThere, tone: "ok" }];
  if (m.followed) return [{ text: u.followed, tone: "muted" }];
  return [{ text: m.at_sntbg ? u.received : m.sntbg_only && !connected ? u.toAgree : u.none, tone: "muted" }];
}
const urgency = (m: SntbgModule) => (m.unlawful || m.gaps ? 0 : m.without_ref ? 1 : 2);
const records = (m: SntbgModule) => m.followed || m.at_sntbg + m.gaps;
/** Kept in the SNTBG alone, and nothing received yet. */
const waits = (m: SntbgModule) => m.sntbg_only && !records(m);

/** What people know the record by: the number of the tree, the slip or the lot. */
function nameOf(r: SntbgRecord): string {
  const p = r.payload ?? {};
  if (p.painted_number) return t.tree(p.painted_number);
  return p.lot ?? (p.trees ? p.reference : null) ?? r.record_key;
}

/** A tree of the register opens its own file. */
const isTree = (r: SntbgRecord) => r.source === "foresterie" && !!r.payload?.tree_code;

function ModuleSheet({ module, connected, onClose }: { module: SntbgModule; connected: boolean; onClose: () => void }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const [rows, setRows] = useState<SntbgRecord[] | null>(null);
  const [error, setError] = useState(false);
  const [tree, setTree] = useState<SntbgRecord | null>(null);
  useEffect(() => {
    let alive = true;
    getSntbgRecords(module.code).then(
      (r) => alive && setRows(r),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, [module.code]);
  return (
    <RecordSheet Icon={ICONS[module.code] ?? Boxes} title={module.label} subtitle={module.content} onClose={onClose} testID="sntbg-sheet">
      <View>
        <Txt variant="small" bold>
          {module.rule}
        </Txt>
        <Txt variant="caption" tone="muted">
          {module.legal_ref}
        </Txt>
      </View>
      {error ? (
        <Txt tone="risk">{t.error}</Txt>
      ) : !rows ? (
        <ActivityIndicator />
      ) : !rows.length ? (
        <Txt tone="muted">{module.sntbg_only && !connected ? t.toAgree : t.noRecord}</Txt>
      ) : (
        <View testID={`sntbg-records-${module.code}`}>
          {rows.length < module.followed ? (
            <Txt variant="caption" tone="muted">
              {t.latest(rows.length)}
            </Txt>
          ) : null}
          {rows.map((r) => {
            const p = r.payload ?? {};
            const tone = RISK.includes(r.status) ? "risk" : WARN.includes(r.status) ? "warn" : GOOD.includes(r.status) ? "ok" : "neutral";
            const pill = <Pill label={t.one[r.status]} tone={tone} />;
            return (
              <Pressable
                key={`${r.source}-${r.record_key}`}
                testID={`sntbg-record-${r.record_key}`}
                disabled={!isTree(r)}
                onPress={() => setTree(r)}
                accessibilityRole={isTree(r) ? "button" : undefined}
                accessibilityHint={isTree(r) ? t.openTree : undefined}
                style={(state) => [s.record, ((state as { hovered?: boolean }).hovered || state.pressed) && isTree(r) && s.recordHover]}
              >
                <View style={s.flex}>
                  <Txt variant="small" bold>
                    {[nameOf(r), p.species].filter(Boolean).join(" · ")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[p.aac, p.operator, p.felled_at ? t.felledOn(frDate(p.felled_at)) : null, p.trees?.length ? t.logs(p.trees.length) : null, r.source === "sntbg" ? t.source.sntbg : null].filter(Boolean).join(" · ")}
                  </Txt>
                  {r.sntbg_ref ? <Txt variant="caption">{`${fr.timber.cols.ref} : ${r.sntbg_ref.slice(0, 60)}`}</Txt> : null}
                  {r.message ? (
                    <Txt variant="caption" tone="warn">
                      {r.message}
                    </Txt>
                  ) : null}
                  {desktop ? null : <View style={s.pill}>{pill}</View>}
                </View>
                {desktop ? pill : null}
                {isTree(r) ? <ChevronRight size={16} color={theme.c.muted} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {tree ? (
        <TreeSheet
          tree={{ tree_code: tree.record_key, painted_number: tree.payload?.painted_number ?? null, species_scientific_name: tree.payload?.species ?? null }}
          onClose={() => setTree(null)}
        />
      ) : null}
    </RecordSheet>
  );
}

/** The modules the SNTBG alone holds, until the exchange of data is agreed. */
function Waiting({ modules, connected, onOpen }: { modules: SntbgModule[]; connected: boolean; onOpen: (m: SntbgModule) => void }) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  if (!modules.length) return null;
  return (
    <Card style={s.waiting} testID="sntbg-waiting">
      <View>
        <Txt variant="body" bold accessibilityRole="header">
          {connected ? t.waitingConnected : t.waiting}
        </Txt>
        {connected ? null : (
          <Txt variant="small" tone="muted">
            {t.waitingHint}
          </Txt>
        )}
      </View>
      <View style={[s.tiles, desktop && s.tilesWide]}>
        {modules.map((m) => {
          const Icon = ICONS[m.code] ?? Boxes;
          return (
            <Pressable
              key={m.code}
              testID={`sntbg-module-${m.code}`}
              onPress={() => onOpen(m)}
              accessibilityRole="button"
              style={(state) => [s.tile, desktop && s.flex, ((state as { hovered?: boolean }).hovered || state.pressed) && s.recordHover]}
            >
              <Icon size={22} color={theme.c.olive} strokeWidth={1.6} />
              <View style={s.flex}>
                <Txt variant="small" bold>
                  {m.label}
                </Txt>
                <Txt variant="caption" tone="muted">
                  {m.content}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/** The Ministry's watch over the SNTBG: its nine modules, the rule of each, and what is missing. */
export default function SntbgScreen() {
  const theme = useTheme();
  const s = useStyles();
  const [data, setData] = useState<SntbgFollowUp | null>(null);
  const [opened, setOpened] = useState<SntbgModule | null>(null);
  const [cell, setCell] = useState<Cell | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    getSntbgFollowUp()
      .then(setData, () => setFailed(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const modules = data?.modules ?? [];
  const sum = (count: (m: SntbgModule) => number) => modules.reduce((n, m) => n + count(m), 0);
  const waiting = modules.filter(waits);
  const total = modules.length - waiting.length;
  const onBand: Record<Cell, string> = { reference: theme.c.okOnForest, sans: theme.c.goldBright, ecart: theme.c.riskOnForest };
  const name = (m: SntbgModule) => <NameCell Icon={ICONS[m.code] ?? Boxes} title={m.label} detail={m.content} />;
  const dots = { risk: theme.c.risk, warn: theme.c.gold, ok: theme.c.ok, muted: theme.c.line };
  const state = (m: SntbgModule) => (
    <View style={s.states}>
      {situation(m, data?.connected ?? false).map((f) => (
        <View key={f.text} style={s.state}>
          <View style={[s.dot, { backgroundColor: dots[f.tone] }]} />
          <Txt variant="small" bold={f.tone === "risk" || f.tone === "warn"} tone={f.tone === "ok" ? "ink" : f.tone} style={s.flex}>
            {f.text}
          </Txt>
        </View>
      ))}
    </View>
  );

  return (
    <RegisterPage<SntbgModule, Cell>
      testID="sntbg"
      total={String(total)}
      heading={t.heading(total, modules.length)}
      note={t.note}
      cells={{
        title: fr.ministry.cols.state,
        selected: cell,
        onSelect: (key) => {
          haptic("select");
          setCell(cell === key ? null : key);
        },
        items: CELLS.map((key) => ({ key, testID: `sntbg-cell-${key}`, label: t.cells[key], count: sum(COUNT[key]), color: onBand[key] })),
      }}
      sides={[]}
      title={t.modules}
      active={activeFilters(["cell", cell && t.cells[cell], () => setCell(null)])}
      onClear={cell ? () => setCell(null) : undefined}
      notice={<SntbgBridge connected={data?.connected ?? false} legalRef={data?.legal_ref} />}
      footnote={cell ? null : <Waiting modules={waiting} connected={data?.connected ?? false} onOpen={setOpened} />}
      rows={modules.filter((m) => !waits(m) && (!cell || COUNT[cell](m) > 0)).sort((a, b) => urgency(a) - urgency(b))}
      rowKey={(m) => m.code}
      rowTestID={(m) => `sntbg-module-${m.code}`}
      onOpen={setOpened}
      columns={[
        { key: "module", title: t.cols.module, flex: 1.5, render: name },
        { key: "rule", title: t.cols.rule, flex: 1.5, render: (m) => <TextCell text={m.rule} note={m.legal_ref} /> },
        {
          key: "records",
          title: t.cols.records,
          width: 140,
          render: (m) => (
            <Txt variant="small" numeric bold={records(m) > 0} tone={records(m) ? "ink" : "muted"}>
              {records(m) ? String(records(m)) : "—"}
            </Txt>
          ),
        },
        { key: "situation", title: t.cols.situation, flex: 1, render: state },
      ]}
      phoneRow={(m) => (
        <>
          {name(m)}
          <Txt variant="caption">{`${m.rule} (${m.legal_ref})`}</Txt>
          {state(m)}
        </>
      )}
      ready={data != null}
      loading={loading}
      error={failed && !data}
      onReload={load}
      empty={t.empty}
    >
      {opened ? <ModuleSheet module={opened} connected={data?.connected ?? false} onClose={() => setOpened(null)} /> : null}
    </RegisterPage>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  states: { gap: 2 },
  state: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  record: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.sm, borderBottomWidth: 1, borderBottomColor: th.c.line },
  pill: { alignItems: "flex-start", paddingTop: th.space.sm },
  recordHover: { backgroundColor: th.c.surface2 },
  waiting: { padding: th.space.lg, gap: th.space.md, borderRadius: th.radius.md },
  tiles: { gap: th.space.sm },
  tilesWide: { flexDirection: "row", gap: th.space.md },
  tile: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    padding: th.space.md,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: th.c.line,
  },
}));
