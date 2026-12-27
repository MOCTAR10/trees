import { Boxes, Container, NotebookPen, Package } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { getSntbgFollowUp, getSntbgRecords, SntbgFollowUp, SntbgModule, SntbgRecord } from "../../api/client";
import { FieldCheckIcon } from "../../design/MinistryIcons";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Pill, Txt } from "../../design/ui";
import { ForestTreeIcon, IconProps, LogTruckIcon, SawmillIcon, StumpIcon } from "../../design/WoodIcons";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { activeFilters } from "./FilterPanel";
import RecordSheet from "./RecordSheet";
import RegisterPage, { NameCell, TextCell } from "./RegisterPage";
import SntbgBridge from "./SntbgBridge";

const t = fr.sntbg;
const WARN = ["sans_reference", "ecart", "inconnu"];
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
  reference: (m) => m.at_sntbg,
  sans: (m) => m.without_ref,
  ecart: (m) => m.gaps,
};

/** What people know the record by: the number painted on the trunk, the slip or the lot. */
function nameOf(r: SntbgRecord): string {
  const p = r.payload ?? {};
  if (p.painted_number) return t.tree(p.painted_number);
  return p.lot ?? (p.trees ? p.reference : null) ?? r.record_key;
}

function ModuleSheet({ module, onClose }: { module: SntbgModule; onClose: () => void }) {
  const s = useStyles();
  const [rows, setRows] = useState<SntbgRecord[] | null>(null);
  const [error, setError] = useState(false);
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
        <Txt tone="muted">{t.noRecord}</Txt>
      ) : (
        <View testID={`sntbg-records-${module.code}`}>
          {rows.length < module.followed ? (
            <Txt variant="caption" tone="muted">
              {t.latest(rows.length)}
            </Txt>
          ) : null}
          {rows.map((r) => {
            const p = r.payload ?? {};
            return (
              <View key={`${r.source}-${r.record_key}`} style={s.record}>
                <View style={s.flex}>
                  <Txt variant="small" bold>
                    {[nameOf(r), p.species].filter(Boolean).join(" · ")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[p.aac, p.operator, p.trees?.length ? t.logs(p.trees.length) : null, t.source[r.source]].filter(Boolean).join(" · ")}
                  </Txt>
                  {r.sntbg_ref ? <Txt variant="caption">{`${fr.timber.cols.ref} : ${r.sntbg_ref.slice(0, 60)}`}</Txt> : null}
                  {r.message ? (
                    <Txt variant="caption" tone="warn">
                      {r.message}
                    </Txt>
                  ) : null}
                </View>
                <Pill label={t.one[r.status]} tone={WARN.includes(r.status) ? "warn" : "neutral"} />
              </View>
            );
          })}
        </View>
      )}
    </RecordSheet>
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
  const total = sum((m) => m.followed);
  const onBand: Record<Cell, string> = { reference: theme.c.okOnForest, sans: theme.c.goldBright, ecart: theme.c.riskOnForest };
  const name = (m: SntbgModule) => <NameCell Icon={ICONS[m.code] ?? Boxes} title={m.label} detail={m.content} />;
  const figure = (count: (m: SntbgModule) => number, warn = false) => (m: SntbgModule) => (
    <Txt variant="small" numeric bold={count(m) > 0} tone={!count(m) ? "muted" : warn ? "warn" : "ink"} style={s.right}>
      {count(m) ? String(count(m)) : "—"}
    </Txt>
  );

  return (
    <RegisterPage<SntbgModule, Cell>
      testID="sntbg"
      total={String(total)}
      heading={t.heading(total)}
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
      rows={modules.filter((m) => !cell || COUNT[cell](m) > 0)}
      rowKey={(m) => m.code}
      rowTestID={(m) => `sntbg-module-${m.code}`}
      onOpen={setOpened}
      columns={[
        { key: "module", title: t.cols.module, flex: 1.5, render: name },
        { key: "rule", title: t.cols.rule, flex: 1.5, render: (m) => <TextCell text={m.rule} note={m.legal_ref} /> },
        { key: "followed", title: t.cols.followed, width: 76, align: "right", render: figure((m) => m.followed) },
        { key: "reference", title: t.cells.reference, width: 96, align: "right", render: figure(COUNT.reference) },
        { key: "sans", title: t.cells.sans, width: 122, align: "right", render: figure(COUNT.sans, true) },
        { key: "ecart", title: t.cells.ecart, width: 76, align: "right", render: figure(COUNT.ecart, true) },
      ]}
      phoneRow={(m) => (
        <>
          {name(m)}
          <Txt variant="caption">{`${m.rule} (${m.legal_ref})`}</Txt>
          <Txt variant="caption" tone={m.without_ref || m.gaps ? "warn" : "muted"}>
            {[m.followed ? `${t.cols.followed} : ${m.followed}` : null, ...CELLS.map((k) => (COUNT[k](m) ? `${t.cells[k]} : ${COUNT[k](m)}` : null))].filter(Boolean).join(" · ") || t.nothing}
          </Txt>
        </>
      )}
      ready={data != null}
      loading={loading}
      error={failed && !data}
      onReload={load}
      empty={t.empty}
    >
      {opened ? <ModuleSheet module={opened} onClose={() => setOpened(null)} /> : null}
    </RegisterPage>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  right: { textAlign: "right" },
  record: { flexDirection: "row", alignItems: "center", gap: th.space.md, paddingVertical: th.space.sm, borderBottomWidth: 1, borderBottomColor: th.c.line },
}));
