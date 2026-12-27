import {
  Axe,
  Boxes,
  ClipboardCheck,
  Container,
  Factory,
  LucideIcon,
  NotebookPen,
  Package,
  Send,
  ShieldCheck,
  TreePine,
  Truck,
} from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import {
  getSntbgGateway,
  getSntbgRecords,
  prepareSntbg,
  sendSntbg,
  SntbgGateway,
  SntbgModule,
  SntbgRecord,
} from "../../api/client";
import { frDate } from "../../design/format";
import { useDesktop } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, Pill, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import RecordSheet from "./RecordSheet";
import { activeFilters } from "./FilterPanel";
import RegisterPage, { NameCell, TextCell } from "./RegisterPage";

const t = fr.sntbg;
const OUT = ["pret", "connu", "envoye", "simule", "refuse"] as const;
const IN = ["rapproche", "ecart", "inconnu", "recu"] as const;
const WARN = ["refuse", "ecart", "inconnu"];
const ICONS: Record<string, LucideIcon> = {
  inventaire: TreePine,
  abattage: Axe,
  carnet_chantier: NotebookPen,
  transformation: Factory,
  transport: Truck,
  stocks: Boxes,
  colisage: Package,
  empotage: Container,
  controle: ClipboardCheck,
};

type Cell = "pret" | "connu" | "passe" | "examiner";
const CELLS: Cell[] = ["pret", "connu", "passe", "examiner"];
const COUNT: Record<Cell, (m: SntbgModule) => number> = {
  pret: (m) => m.outgoing.pret,
  connu: (m) => m.outgoing.connu,
  passe: (m) => m.outgoing.envoye + m.outgoing.simule,
  examiner: (m) => m.outgoing.refuse + m.incoming.ecart + m.incoming.inconnu,
};
const all = (m: SntbgModule) => [...Object.values(m.outgoing), ...Object.values(m.incoming)].reduce((a, b) => a + b, 0);

const moment = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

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
  const states = [...OUT.map((k) => [k, module.outgoing[k]] as const), ...IN.map((k) => [k, module.incoming[k]] as const)].filter(([, n]) => n);
  const total = all(module);
  return (
    <RecordSheet Icon={ICONS[module.code] ?? Boxes} title={module.label} subtitle={module.content} onClose={onClose} testID="sntbg-sheet">
      {states.length ? (
        <View style={s.pills}>
          {states.map(([k, n]) => (
            <Pill key={k} label={`${n} ${t.state[k]}`} tone={WARN.includes(k) ? "warn" : "neutral"} />
          ))}
        </View>
      ) : null}
      {error ? (
        <Txt tone="risk">{t.error}</Txt>
      ) : !rows ? (
        <ActivityIndicator />
      ) : !rows.length ? (
        <Txt tone="muted">{module.sends ? t.noRecord : t.receiveOnly}</Txt>
      ) : (
        <View testID={`sntbg-records-${module.code}`}>
          {rows.length < total ? (
            <Txt variant="caption" tone="muted">
              {t.latest(rows.length, total)}
            </Txt>
          ) : null}
          {rows.map((r) => {
            const state = r.simulated ? "simule" : r.status;
            const p = r.payload ?? {};
            return (
              <View key={r.id} style={s.record}>
                <View style={s.flex}>
                  <Txt variant="small" bold>
                    {[nameOf(r), p.species].filter(Boolean).join(" · ")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {[p.aac, p.operator, p.trees?.length ? t.logs(p.trees.length) : null, t.direction[r.direction], frDate(r.updated_at)].filter(Boolean).join(" · ")}
                  </Txt>
                  {r.sntbg_ref ? <Txt variant="caption">{`${fr.timber.cols.ref} : ${r.sntbg_ref.slice(0, 60)}`}</Txt> : null}
                  {r.message ? (
                    <Txt variant="caption" tone="warn">
                      {r.message}
                    </Txt>
                  ) : null}
                </View>
                <Pill label={t.one[state]} tone={WARN.includes(state) ? "warn" : "neutral"} />
              </View>
            );
          })}
        </View>
      )}
    </RecordSheet>
  );
}

/** Our side of the gateway with the SNTBG: its nine modules, what is ready, sent and received. */
export default function SntbgScreen() {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const [gateway, setGateway] = useState<SntbgGateway | null>(null);
  const [opened, setOpened] = useState<SntbgModule | null>(null);
  const [cell, setCell] = useState<Cell | null>(null);
  const [busy, setBusy] = useState<"prepare" | "send" | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    getSntbgGateway()
      .then(setGateway, () => setFailed(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const run = async (kind: "prepare" | "send", action: () => Promise<string>) => {
    setBusy(kind);
    setError(null);
    setInfo(null);
    try {
      setInfo(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : t.error);
    } finally {
      setBusy(null);
    }
  };
  const prepare = () =>
    run("prepare", async () => {
      setGateway(await prepareSntbg());
      return t.prepared;
    });
  const send = (simulate: boolean) =>
    run("send", async () => {
      const r = await sendSntbg(simulate);
      setGateway(await getSntbgGateway());
      return r.stopped ?? t.result(r.sent, r.refused, r.remaining, simulate);
    });

  const connected = gateway?.connected ?? false;
  const modules = gateway?.modules ?? [];
  const sum = (count: (m: SntbgModule) => number) => modules.reduce((n, m) => n + count(m), 0);
  const total = sum((m) => Object.values(m.outgoing).reduce((a, b) => a + b, 0));
  const lastAt = modules.map((m) => m.last_at).filter((d): d is string => d != null).sort().at(-1);
  const onBand: Record<Cell, string> = { pret: theme.c.goldBright, connu: theme.c.okOnForest, passe: theme.c.onForestMuted, examiner: theme.c.riskOnForest };
  const name = (m: SntbgModule) => <NameCell Icon={ICONS[m.code] ?? Boxes} title={m.label} detail={m.content} />;
  const figure = (key: Cell) => (m: SntbgModule) =>
    m.sends || COUNT[key](m) ? (
      <Txt variant="small" numeric bold={COUNT[key](m) > 0} tone={!COUNT[key](m) ? "muted" : key === "examiner" ? "risk" : "ink"} style={s.right}>
        {String(COUNT[key](m))}
      </Txt>
    ) : (
      <Txt variant="small" tone="muted" style={s.right}>
        —
      </Txt>
    );

  return (
    <RegisterPage<SntbgModule, Cell>
      testID="sntbg"
      total={String(total)}
      heading={t.heading(total)}
      note={lastAt ? t.preparedAt(moment(lastAt)) : t.neverPrepared}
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
      notice={
        <Card style={s.notice}>
          <View style={[s.noticeRow, !desktop && s.column]}>
            <ShieldCheck size={26} color={theme.c.olive} strokeWidth={1.6} />
            <View style={desktop ? s.flex : null}>
              <View style={s.pills}>
                <Txt variant="heading">{t.officialTitle}</Txt>
                <Pill label={connected ? t.connected : t.notConnected} tone={connected ? "ok" : "neutral"} />
              </View>
              <Txt variant="small">{t.official}</Txt>
              <Txt variant="small" tone="muted">
                {connected ? t.connectedHint : t.notConnectedHint}
              </Txt>
              <Txt variant="caption" tone="muted">
                {gateway?.legal_ref}
              </Txt>
            </View>
            <View style={s.actions}>
              <Button testID="sntbg-prepare" label={t.prepare} variant="secondary" compact loading={busy === "prepare"} disabled={!!busy || !gateway} onPress={() => void prepare()} />
              <Button
                testID="sntbg-send"
                label={connected ? t.send : t.simulate}
                compact
                loading={busy === "send"}
                disabled={!!busy || !sum(COUNT.pret)}
                onPress={() => void send(!connected)}
                icon={<Send size={16} color={theme.c.onOlive} />}
              />
            </View>
          </View>
          {info ? (
            <Txt variant="small" bold tone="olive" testID="sntbg-info">
              {info}
            </Txt>
          ) : null}
          {error ? (
            <Txt variant="small" tone="risk">
              {error}
            </Txt>
          ) : null}
        </Card>
      }
      rows={modules.filter((m) => !cell || COUNT[cell](m) > 0)}
      rowKey={(m) => m.code}
      rowTestID={(m) => `sntbg-module-${m.code}`}
      onOpen={setOpened}
      columns={[
        { key: "module", title: t.cols.module, flex: 2.6, render: name },
        { key: "way", title: t.cols.way, flex: 1, render: (m) => <TextCell text={m.sends ? t.ways.both : t.ways.receive} tone={m.sends ? "ink" : "muted"} /> },
        { key: "pret", title: t.cols.ready, width: 84, align: "right", render: figure("pret") },
        { key: "connu", title: t.cols.known, width: 100, align: "right", render: figure("connu") },
        { key: "passe", title: connected ? t.cols.passed : t.cols.simulated, width: 92, align: "right", render: figure("passe") },
        { key: "examiner", title: t.cols.examine, width: 110, align: "right", render: figure("examiner") },
      ]}
      phoneRow={(m) => (
        <>
          {name(m)}
          <Txt variant="caption" tone={COUNT.examiner(m) ? "warn" : "muted"}>
            {CELLS.filter((k) => COUNT[k](m))
              .map((k) => `${t.cells[k]} : ${COUNT[k](m)}`)
              .join(" · ") || (m.sends ? t.nothing : t.receiveOnly)}
          </Txt>
        </>
      )}
      ready={gateway != null}
      loading={loading}
      error={failed && !gateway}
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
  notice: { padding: th.space.lg, gap: th.space.sm, borderRadius: th.radius.md },
  noticeRow: { flexDirection: "row", alignItems: "center", gap: th.space.lg },
  column: { flexDirection: "column", alignItems: "stretch", gap: th.space.md },
  actions: { gap: th.space.sm },
  pills: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  record: { flexDirection: "row", alignItems: "center", gap: th.space.md, paddingVertical: th.space.sm, borderBottomWidth: 1, borderBottomColor: th.c.line },
}));
