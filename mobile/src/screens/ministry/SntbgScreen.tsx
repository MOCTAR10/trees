import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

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
import { Button, Card, EmptyState, Pill, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

const t = fr.sntbg;
const OUT = ["pret", "connu", "envoye", "simule", "refuse"] as const;
const IN = ["rapproche", "ecart", "inconnu", "recu"] as const;
const WARN = ["refuse", "ecart", "inconnu"];

function summary(m: SntbgModule): string {
  const parts = [
    ...OUT.filter((k) => m.outgoing[k]).map((k) => `${m.outgoing[k]} ${t.state[k]}`),
    ...IN.filter((k) => m.incoming[k]).map((k) => `${m.incoming[k]} ${t.state[k]}`),
  ];
  return parts.join(" · ") || (m.sends ? t.nothing : t.receiveOnly);
}

function Records({ module }: { module: SntbgModule }) {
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
  }, [module]);
  if (error) return <Txt tone="risk">{t.error}</Txt>;
  if (!rows) return <ActivityIndicator />;
  if (!rows.length) return <Txt tone="muted">{t.noRecord}</Txt>;
  return (
    <View testID={`sntbg-records-${module.code}`}>
      {rows.map((r) => {
        const state = r.simulated ? "simule" : r.status;
        return (
          <View key={r.id} style={s.record}>
            <View style={s.flex}>
              <Txt variant="small" bold>
                {r.record_key}
              </Txt>
              <Txt variant="caption" tone="muted">
                {[t.direction[r.direction], frDate(r.updated_at), r.sntbg_ref?.slice(0, 60), r.message].filter(Boolean).join(" · ")}
              </Txt>
            </View>
            <Pill label={t.one[state]} tone={WARN.includes(state) ? "warn" : "neutral"} />
          </View>
        );
      })}
    </View>
  );
}

/** Our side of the gateway with the SNTBG: its nine modules, what is ready, sent and received. */
export default function SntbgScreen() {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const [gateway, setGateway] = useState<SntbgGateway | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<"prepare" | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    getSntbgGateway().then(setGateway, () => setError(t.error));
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

  if (!gateway) {
    return error ? <EmptyState message={error} /> : <ActivityIndicator style={s.loader} color={theme.c.olive} />;
  }
  const ready = gateway.modules.reduce((n, m) => n + m.outgoing.pret, 0);
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} testID="sntbg-screen">
      <Card>
        <View style={s.row}>
          <Pill label={gateway.connected ? t.connected : t.notConnected} tone={gateway.connected ? "ok" : "neutral"} />
          <Txt variant="caption" tone="muted" style={s.flex}>
            {gateway.legal_ref}
          </Txt>
        </View>
        <Txt>{t.intro}</Txt>
        <Txt variant="small" tone="muted">
          {gateway.connected ? t.connectedHint : t.notConnectedHint}
        </Txt>
        <View style={[s.row, !desktop && s.column]}>
          <Button testID="sntbg-prepare" label={t.prepare} variant="secondary" loading={busy === "prepare"} disabled={!!busy} onPress={() => void prepare()} />
          <Button
            testID="sntbg-send"
            label={gateway.connected ? t.send : t.simulate}
            loading={busy === "send"}
            disabled={!!busy || !ready}
            onPress={() => void send(!gateway.connected)}
          />
        </View>
        {info ? (
          <Txt variant="small" tone="olive" testID="sntbg-info">
            {info}
          </Txt>
        ) : null}
        {error ? (
          <Txt variant="small" tone="risk">
            {error}
          </Txt>
        ) : null}
      </Card>
      <Txt variant="label" tone="gold">
        {t.modules}
      </Txt>
      <Card>
        {gateway.modules.map((m, i) => (
          <View key={m.code} style={i ? s.module : null}>
            <Pressable
              testID={`sntbg-module-${m.code}`}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === m.code }}
              onPress={() => setOpen(open === m.code ? null : m.code)}
              style={desktop ? s.row : null}
            >
              <View style={s.flex}>
                <Txt bold>{m.label}</Txt>
                <Txt variant="caption" tone="muted">
                  {m.content}
                </Txt>
              </View>
              <Txt variant="small" tone={WARN.some((k) => ({ ...m.outgoing, ...m.incoming })[k as "refuse"]) ? "warn" : "muted"}>
                {summary(m)}
              </Txt>
            </Pressable>
            {open === m.code ? <Records module={m} /> : null}
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  loader: { marginTop: th.space.xxl },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md },
  column: { flexDirection: "column", alignItems: "stretch" },
  module: { borderTopWidth: 1, borderTopColor: th.c.line, paddingTop: th.space.md, marginTop: th.space.md },
  record: { flexDirection: "row", alignItems: "center", gap: th.space.md, paddingVertical: th.space.sm },
}));
