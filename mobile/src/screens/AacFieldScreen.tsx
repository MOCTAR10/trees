import { MapPin, ScanLine, Users } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import MapView, { Marker, Polygon } from "react-native-maps";

import { AacField, AacTree, getAacField, ScanTarget } from "../api/client";
import { dec } from "../design/format";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, Divider, EmptyState, Pill, ScreenHeader, Segmented, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { toPolygons } from "../utils/geojson";
import { regionForBox } from "../utils/mapMath";
import { treeLabel } from "../utils/trees";

const t = fr.aacField;
const MEASURED = "#5DBE7E";
const TO_MEASURE = "#D9B44A";
const MINE = "#2C64A6";

type Tab = "todo" | "done";

interface Props {
  id: number;
  onBack: () => void;
  /** Absent on the web, where nobody scans. */
  onScan?: (target: ScanTarget) => void;
}

function personName(m: AacField["team"][number]): string {
  return [m.first_name, m.last_name].filter(Boolean).join(" ") || m.display_name;
}

/** The trees of an AAC on the ground: measured, still to measure, and who works there. */
export default function AacFieldScreen({ id, onBack, onScan }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const [data, setData] = useState<AacField | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>("todo");
  const [focused, setFocused] = useState<number | null>(null);
  const mapRef = useRef<MapView>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setData(await getAacField(id));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const polygons = useMemo(() => toPolygons(data?.geometry ?? null), [data]);
  const region = useMemo(() => {
    // The outline alone when it is known: one misplaced tree would shrink the whole AAC to a dot.
    const points = polygons.length
      ? polygons.flat()
      : (data?.trees ?? [])
          .filter((tr) => tr.latitude != null && tr.longitude != null)
          .map((tr) => ({ latitude: tr.latitude as number, longitude: tr.longitude as number }));
    if (!points.length) return null;
    const lats = points.map((p) => p.latitude);
    const lons = points.map((p) => p.longitude);
    return regionForBox(Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats));
  }, [polygons, data]);

  const focus = (tree: AacTree) => {
    setFocused(tree.id);
    if (tree.latitude == null || tree.longitude == null) return;
    mapRef.current?.animateToRegion(
      { latitude: tree.latitude, longitude: tree.longitude, latitudeDelta: 0.004, longitudeDelta: 0.004 },
      400,
    );
  };

  const header = (
    <ScreenHeader eyebrow={t.eyebrow} title={data?.label ?? t.eyebrow} onBack={onBack} backLabel={fr.history.back} />
  );

  if (loading && !data) {
    return (
      <View style={s.screen}>
        {header}
        <ActivityIndicator style={s.loader} color={theme.c.olive} />
      </View>
    );
  }
  if (!data) {
    return (
      <View style={s.screen}>
        {header}
        <EmptyState message={t.loadError} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
      </View>
    );
  }

  const todo = data.trees.filter((tr) => !tr.measured);
  const done = data.trees.filter((tr) => tr.measured);
  const list = tab === "todo" ? todo : done;
  const ratio = data.progress.total ? data.progress.measured / data.progress.total : 0;

  return (
    <View style={s.screen} testID="aac-screen">
      {header}
      <ScrollView contentContainerStyle={s.content}>
        <Card raised>
          <View style={s.aacRow}>
            <MapPin size={16} color={theme.c.goldInk} />
            <Txt variant="small" bold style={s.flex} testID="aac-title">
              {[data.ufa_label, data.title_reference, data.campaign_year].filter(Boolean).join(" · ")}
            </Txt>
            <Pill tone={data.status === "ouvert" ? "ok" : "neutral"} label={t.aacStatus(data.status)} />
          </View>
          <View style={s.progressHead}>
            <Txt variant="heading" numeric testID="aac-progress">
              {`${data.progress.measured}/${data.progress.total}`}
            </Txt>
            <Txt variant="caption" tone="muted" style={s.flex}>
              {t.progressLabel}
            </Txt>
            <Txt variant="small" tone="gold" bold>
              {`${dec(ratio * 100, 0)} %`}
            </Txt>
          </View>
          <View style={s.track}>
            <View style={[s.fill, { width: `${Math.min(ratio, 1) * 100}%` }]} />
          </View>

          {onScan && data.status !== "ferme" ? (
            <Button
              testID="aac-scan"
              label={t.scan}
              onPress={() => onScan({ id: data.id, title: data.label, aac: true })}
              icon={<ScanLine size={18} color={theme.c.onOlive} strokeWidth={2.3} />}
              style={s.cta}
            />
          ) : null}
        </Card>

        {region ? (
          <View style={s.mapCard}>
            <MapView
              ref={mapRef}
              style={s.map}
              initialRegion={region}
              toolbarEnabled={false}
              showsUserLocation
              testID="aac-map"
            >
              {polygons.map((coords, i) => (
                <Polygon
                  key={`aac-${i}`}
                  coordinates={coords}
                  strokeColor={theme.c.gold}
                  fillColor="rgba(217,180,74,0.12)"
                  strokeWidth={2.5}
                />
              ))}
              {data.trees
                .filter((tr) => tr.latitude != null && tr.longitude != null)
                .map((tr) => (
                  <Marker
                    key={tr.id}
                    testID={`aac-marker-${tr.id}`}
                    coordinate={{ latitude: tr.latitude as number, longitude: tr.longitude as number }}
                    title={treeLabel(tr)}
                    description={tr.species_scientific_name ?? undefined}
                    pinColor={tr.measured_by_me ? MINE : tr.measured ? MEASURED : TO_MEASURE}
                    opacity={focused == null || focused === tr.id ? 1 : 0.55}
                  />
                ))}
            </MapView>
            <View style={s.legend}>
              <Legend color={TO_MEASURE} label={t.legendTodo} />
              <Legend color={MEASURED} label={t.legendDone} />
              <Legend color={MINE} label={t.legendMine} />
            </View>
          </View>
        ) : null}

        <Card>
          <Segmented
            options={[
              { key: "todo", label: t.tabTodo(todo.length) },
              { key: "done", label: t.tabDone(done.length) },
            ]}
            value={tab}
            onChange={setTab}
            testID="aac-tabs"
          />
          {list.length === 0 ? (
            <Txt variant="small" tone="muted" testID="aac-list-empty">
              {!data.trees.length ? t.noTrees : tab === "todo" ? t.allMeasured : t.noneMeasured}
            </Txt>
          ) : (
            list.map((tr, i) => (
              <View key={tr.id}>
                {i > 0 ? <Divider /> : null}
                <Pressable
                  testID={`aac-tree-${tr.id}`}
                  onPress={() => focus(tr)}
                  accessibilityRole="button"
                  style={({ pressed }) => [s.treeRow, focused === tr.id && s.treeFocused, pressed && s.pressed]}
                >
                  <View
                    style={[
                      s.dot,
                      { backgroundColor: tr.measured_by_me ? MINE : tr.measured ? MEASURED : TO_MEASURE },
                    ]}
                  />
                  <View style={s.flex}>
                    <Txt variant="small" bold>
                      {treeLabel(tr)}
                    </Txt>
                    <Txt variant="caption" tone="muted">
                      {[
                        tr.species_scientific_name,
                        tr.measured_dbh_cm != null ? `${dec(tr.measured_dbh_cm)} cm` : null,
                        fr.traceability.registryStatus[tr.status] ?? tr.status,
                        tr.latitude == null ? t.noPosition : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Txt>
                  </View>
                  {tr.measured_by_me ? <Pill tone="info" label={t.byMe} /> : null}
                </Pressable>
              </View>
            ))
          )}
        </Card>

        <Card>
          <View style={s.aacRow}>
            <Users size={16} color={theme.c.olive} />
            <Txt variant="label" tone="muted">
              {data.team.length ? t.team(data.team.length) : t.noTeam}
            </Txt>
          </View>
          {data.team.map((m) => (
            <View key={m.user_id} style={s.memberRow} testID={`aac-member-${m.user_id}`}>
              <Txt variant="small" bold style={s.flex}>
                {personName(m)}
              </Txt>
              <Txt variant="caption" tone="muted">
                {t.memberScans(m.scans)}
              </Txt>
            </View>
          ))}
        </Card>

      </ScrollView>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const s = useStyles();
  return (
    <View style={s.legendItem}>
      <View style={[s.dot, { backgroundColor: color }]} />
      <Txt variant="caption" tone="muted">
        {label}
      </Txt>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.bg },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  loader: { flex: 1 },
  flex: { flex: 1 },
  aacRow: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  progressHead: { flexDirection: "row", alignItems: "baseline", gap: th.space.sm, marginTop: th.space.xs },
  track: { height: 6, borderRadius: 3, backgroundColor: th.c.surface2, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: th.c.gold },
  cta: { marginTop: th.space.sm },
  mapCard: {
    borderRadius: th.radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  map: { height: 260 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: th.space.md, padding: th.space.sm },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  treeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    paddingVertical: th.space.sm,
    paddingHorizontal: th.space.xs,
    borderRadius: th.radius.sm,
  },
  treeFocused: { backgroundColor: th.c.oliveSoft },
  pressed: { opacity: 0.7 },
  memberRow: { flexDirection: "row", alignItems: "center", gap: th.space.sm, paddingVertical: th.space.xs },
}));
