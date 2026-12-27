import * as Location from "expo-location";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";

import { NearbyTree, nearbyTrees, RegistryStatus } from "../api/client";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Divider, Pill, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { savedTreesNear } from "../storage/fellings";
import { isNetworkError } from "../storage/queue";
import { distanceLabel, treeLabel } from "../utils/trees";

const t = fr.trees;
const TYPING_MS = 250;

interface Props {
  onPick: (tree: NearbyTree) => void;
  status?: RegistryStatus;
  /** Position already known by the screen; otherwise the phone is asked for it. */
  position?: { latitude: number; longitude: number } | null;
  /** The number typed is on no tree of the list: a tree to enter in the inventory. */
  onNew?: (number: string) => void;
  /** Validated text that is not a tree number (slip reference…). */
  onSubmit?: (text: string) => void;
  /** The Ministry sees the trees of every company. */
  showOrg?: boolean;
  /** Changes when the list must be read again. */
  refresh?: unknown;
}

/** The trees around the agent: the position proposes, the number painted on the trunk confirms. */
export default function TreePicker({ onPick, status, position, onNew, onSubmit, showOrg, refresh }: Props) {
  const s = useStyles();
  const theme = useTheme();
  const [query, setQuery] = useState("");
  const [here, setHere] = useState(position ?? null);
  const [trees, setTrees] = useState<NearbyTree[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  const typed = useRef(false);
  const wanted = query.trim();

  useEffect(() => {
    if (position) {
      setHere(position);
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const { status: allowed } = await Location.requestForegroundPermissionsAsync();
        if (allowed !== "granted") return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (alive) setHere({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      } catch {
        return;
      }
    })();
    return () => {
      alive = false;
    };
  }, [position?.latitude, position?.longitude]);

  useEffect(() => {
    let alive = true;
    const search = async () => {
      setFailed(false);
      try {
        const rows = await nearbyTrees({ ...here, q: wanted || undefined, status });
        if (!alive) return;
        setTrees(rows);
        setOffline(false);
      } catch (err) {
        const saved = isNetworkError(err) ? await savedTreesNear(here, wanted) : null;
        if (!alive) return;
        setTrees(saved ?? []);
        setOffline(!!saved);
        setFailed(!saved);
      }
    };
    const timer = setTimeout(() => void search(), typed.current ? TYPING_MS : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [here?.latitude, here?.longitude, wanted, status, refresh]);

  const known = trees?.some((r) => (r.painted_number ?? "").toUpperCase() === wanted.toUpperCase());

  const validate = () => {
    if (!wanted) return;
    const matches = (trees ?? []).filter((r) => treeLabel(r).toUpperCase().includes(wanted.toUpperCase()));
    if (matches.length === 1) onPick(matches[0]);
    else if (!matches.length) onSubmit?.(wanted);
  };

  return (
    <View style={s.box} testID="tree-picker">
      <TextInput
        testID="tree-number"
        style={s.input}
        value={query}
        onChangeText={(text) => {
          typed.current = true;
          setQuery(text);
        }}
        onSubmitEditing={validate}
        autoCapitalize="characters"
        accessibilityLabel={t.number}
        placeholder={t.number}
        placeholderTextColor={theme.c.muted}
      />
      <Txt variant="label" tone="olive">
        {wanted ? t.matching : here ? t.near : t.all}
      </Txt>
      {offline ? (
        <Txt variant="caption" tone="warn">
          {t.offline}
        </Txt>
      ) : null}
      {failed ? <Txt tone="risk">{t.error}</Txt> : null}
      {!trees ? <ActivityIndicator color={theme.c.olive} /> : null}
      {trees && !trees.length && !failed ? (
        <Txt variant="small" tone="muted">
          {wanted ? t.noMatch(wanted) : t.none}
        </Txt>
      ) : null}
      {trees?.map((r, i) => (
        <View key={r.tree_code}>
          {i > 0 ? <Divider /> : null}
          <Pressable testID={`tree-${r.tree_code}`} accessibilityRole="button" onPress={() => onPick(r)} style={s.row}>
            <View style={s.flex}>
              <Txt bold>{treeLabel(r)}</Txt>
              <Txt variant="caption" tone="muted">
                {[
                  r.species_scientific_name,
                  r.measured_dbh_cm != null ? `Ø ${String(r.measured_dbh_cm).replace(".", ",")} cm` : null,
                  r.aac_label,
                  showOrg ? r.org_name : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Txt>
            </View>
            <View style={s.side}>
              {r.distance_m != null ? (
                <Txt variant="small" bold tone="olive">
                  {distanceLabel(r.distance_m)}
                </Txt>
              ) : null}
              {status ? null : <Pill tone="info" label={fr.traceability.registryStatus[r.status] ?? r.status} />}
            </View>
          </Pressable>
        </View>
      ))}
      {onNew && wanted && trees && !known ? (
        <Button testID="tree-new" variant="secondary" label={t.newTree(wanted)} onPress={() => onNew(wanted)} />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  box: { gap: th.space.sm },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm, paddingVertical: th.space.sm, minHeight: 48 },
  side: { alignItems: "flex-end", gap: 2 },
  input: {
    minHeight: 52,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface2,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 18,
    paddingHorizontal: th.space.md,
  },
}));
