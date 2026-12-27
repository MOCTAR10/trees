import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, ScrollView, View } from "react-native";

import { getLiveFellings, LiveFelling, LiveFellings as Feed } from "../api/client";
import { useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Card, Pill, Txt } from "../design/ui";
import { fr } from "../i18n/fr";

const t = fr.live;
const EVERY_MS = 15000;
/** Received this long after the record: it waited on the phone. */
const LATE_MS = 2 * 60 * 1000;

const time = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function Row({ item }: { item: LiveFelling }) {
  const s = useStyles();
  const desktop = useDesktop();
  const felled = item.event === "abattu";
  const late = new Date(item.received_at).getTime() - new Date(item.happened_at).getTime() > LATE_MS;
  const notes = [
    felled && item.declaration_status !== "autorisee" ? t.notVerified : null,
    felled && !item.announced ? t.notAnnounced : null,
    felled && !item.sntbg_ref ? t.noRef : null,
  ].filter(Boolean);
  return (
    <View style={[s.row, !desktop && s.stack]} testID={`live-${item.tree_code}`}>
      <Txt variant="small" bold style={desktop ? s.time : undefined}>
        {time(item.happened_at)}
      </Txt>
      <View style={s.flex}>
        <Txt variant="small" bold>
          {[item.tree_code, item.species_scientific_name].filter(Boolean).join(" · ")}
        </Txt>
        <Txt variant="caption" tone="muted">
          {[item.org_name, item.aac_label, item.province_name, item.actor].filter(Boolean).join(" · ")}
        </Txt>
        <Txt variant="caption" tone="muted">
          {[
            item.distance_m != null ? t.distance(item.distance_m) : item.latitude != null ? t.located : t.noPosition,
            late ? t.late(time(item.received_at)) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Txt>
        {notes.length ? (
          <Txt variant="caption" tone="warn">
            {notes.join(" · ")}
          </Txt>
        ) : null}
      </View>
      <Pill label={felled ? t.felled : t.announced} tone={felled ? "ok" : "info"} />
    </View>
  );
}

/** Fellings as they happen: announced by the scan before the cut, then confirmed. */
export default function LiveFellings() {
  const theme = useTheme();
  const s = useStyles();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    if (AppState.currentState === "background") return;
    getLiveFellings().then(
      (f) => {
        setFeed(f);
        setError(false);
      },
      () => setError(true),
    );
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, EVERY_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!feed && !error) return <ActivityIndicator style={s.loader} color={theme.c.olive} />;
  const today = feed?.today;
  return (
    <ScrollView contentContainerStyle={s.content} testID="live-fellings">
      <Txt variant="small" tone={error ? "risk" : "muted"}>
        {error ? t.error : t.hint}
      </Txt>
      {today ? (
        <View style={s.figures}>
          {(
            [
              [today.announced, t.figures.announced],
              [today.felled, t.figures.felled],
              [today.unannounced, t.figures.unannounced],
              [today.without_ref, t.figures.withoutRef],
            ] as const
          ).map(([n, label]) => (
            <Card key={label} style={s.figure}>
              <Txt variant="title">{String(n)}</Txt>
              <Txt variant="caption" tone="muted">
                {label}
              </Txt>
            </Card>
          ))}
        </View>
      ) : null}
      {feed ? (
        <Card>{feed.items.length ? feed.items.map((item) => <Row key={item.id} item={item} />) : <Txt tone="muted">{t.empty}</Txt>}</Card>
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  loader: { marginTop: th.space.xxl },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  flex: { flex: 1 },
  figures: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  figure: { flexGrow: 1, flexBasis: 140 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, paddingVertical: th.space.sm, borderBottomWidth: 1, borderBottomColor: th.c.line },
  stack: { flexDirection: "column", alignItems: "flex-start", gap: th.space.xs },
  time: { width: 110 },
}));
