import React from "react";
import { Pressable, View } from "react-native";

import { getMapLayers, ProvinceSummary } from "../../api/client";
import GabonMap from "../../components/gabon/GabonMap";
import { provinceColor } from "../../components/gabon/geometry";
import { NO_PLOTS, PLOT_COLORS, PLOT_KINDS, PLOT_LAYERS, PlotKind, PlotSet, plotsFrom } from "../../components/gabon/plots";
import { short } from "../../design/format";
import { useDesktop } from "../../design/layout";
import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";

const t = fr.ministry.map;

const detail = (p: ProvinceSummary) => (p.surface_ha > 0 ? t.titled(short(p.surface_ha), p.titles) : t.noTitle);

interface Props {
  provinces: ProvinceSummary[];
  height: number;
  /** Granted area of the titles whose province is unknown (absent from the map). */
  unplacedHa?: number;
  focus?: string | null;
  onFocus?: (code: string | null) => void;
  onOpen?: (code: string) => void;
  /** Switches and legend laid over the map (wide desktop) instead of around it. */
  floating?: boolean;
}

/** Map of the area under title by province, with one filter: the outlines laid over it. */
export default function ProvinceMap({ provinces, height, unplacedHa = 0, focus, onFocus, onOpen, floating = false }: Props) {
  const s = useStyles();
  const desktop = useDesktop();
  const [plots, setPlots] = React.useState<PlotSet>(NO_PLOTS);
  const [shown, setShown] = React.useState<Record<PlotKind, boolean>>({ units: true, concessions: false, parks: true });
  React.useEffect(() => {
    let gone = false;
    getMapLayers({ zoom: 7, layers: PLOT_LAYERS })
      .then((data) => !gone && setPlots(plotsFrom(data)))
      .catch((err) => console.warn("map plots unavailable", err));
    return () => {
      gone = true;
    };
  }, []);
  const kinds = PLOT_KINDS.filter((kind) => plots.plots.some((p) => p.kind === kind));
  const values = React.useMemo(() => Object.fromEntries(provinces.map((p) => [p.code, p.surface_ha || 0])), [provinces]);
  const figures = Object.values(values);
  const total = figures.reduce((sum, v) => sum + v, 0);
  const max = Math.max(0, ...figures);

  return (
    <View style={s.root} testID="province-map">
      {kinds.length ? (
        <View style={[s.layers, floating && s.layersOver]} accessibilityLabel={t.plots.choose}>
          {kinds.map((kind) => (
            <Pressable
              key={kind}
              testID={`map-layer-${kind}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: shown[kind] }}
              onPress={() => {
                haptic("select");
                setShown((prev) => ({ ...prev, [kind]: !prev[kind] }));
              }}
              style={(state) => [s.layer, !shown[kind] && s.layerOff, (state as { hovered?: boolean }).hovered && s.layerHover]}
            >
              <View style={[s.swatch, { borderColor: PLOT_COLORS[kind] }, shown[kind] && { backgroundColor: `${PLOT_COLORS[kind]}66` }]} />
              <Txt variant="small" style={s.light}>
                {t.plots.kinds[kind]}
              </Txt>
            </Pressable>
          ))}
        </View>
      ) : null}
      <GabonMap
        provinces={provinces}
        values={values}
        detail={detail}
        focus={focus}
        onFocus={onFocus}
        onOpen={onOpen}
        height={height}
        plots={plots}
        shown={shown}
      />
      <View style={[s.legend, floating && s.legendOver]} pointerEvents="none">
        <View style={s.legendText}>
          <Txt variant="small" bold style={s.light} testID="map-total">
            {t.total(short(total))}
          </Txt>
          {unplacedHa >= 1 ? (
            <Txt variant="caption" style={s.light} testID="map-unplaced">
              {t.unplaced(short(unplacedHa))}
            </Txt>
          ) : null}
          <Txt variant="caption" style={s.muted}>
            {[t.credit, desktop ? t.creditRelief : null, kinds.length ? t.creditPlots : null].filter(Boolean).join(" · ")}
          </Txt>
        </View>
        <View style={s.scale}>
          <Txt variant="caption" style={s.muted}>
            0
          </Txt>
          <View style={s.ramp}>
            {[0, 0.05, 0.35, 0.7, 1].map((k) => (
              <View key={k} style={[s.step, { backgroundColor: provinceColor(k) }]} />
            ))}
          </View>
          <Txt variant="caption" style={s.muted}>
            {`${short(max)} ha`}
          </Txt>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  root: { gap: th.space.sm },
  light: { color: th.c.onForest },
  muted: { color: th.c.onForestMuted },
  layers: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", maxWidth: "100%", zIndex: 2 },
  layersOver: { position: "absolute", top: 0, left: 0, right: 0 },
  layer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 34,
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.sm + 1,
  },
  layerOff: { opacity: 0.6 },
  layerHover: { backgroundColor: "rgba(255,255,255,0.1)" },
  swatch: { width: 14, height: 14, borderRadius: 3, borderWidth: 1.5 },
  legendOver: { position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "flex-end", zIndex: 1 },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: th.space.md,
  },
  legendText: { gap: 1, flexShrink: 1, justifyContent: "center" },
  scale: { flexDirection: "row", alignItems: "center", gap: 6 },
  ramp: { flexDirection: "row", borderRadius: 2, overflow: "hidden" },
  step: { width: 20, height: 10 },
}));
