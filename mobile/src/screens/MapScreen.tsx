import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { ArrowLeft, ChartColumn, Crosshair, Layers, Maximize, Search, SlidersHorizontal, X } from "lucide-react-native";
import React from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  TextStyle,
  useWindowDimensions,
} from "react-native";
import MapView, {
  LongPressEvent,
  MapType,
  Marker,
  Polygon,
  Region,
  UrlTile,
} from "react-native-maps";

import {
  checkMapPoint,
  ForestChecks,
  getMapFeature,
  getMapLayers,
  getMapTiles,
  getProvinces,
  getTimberPositions,
  getNationalContext,
  listGroupTrees,
  listMyTrees,
  listProjects,
  Project,
  MapFeatureDetail,
  MapLayers,
  MapSearchResult,
  MapTileLayer,
  MyTree,
  NationalContext,
  ProvinceSummary,
  RegistryStatus,
  searchMap,
  TimberPosition,
  TimberPositions,
} from "../api/client";
import ForestChecksCard, { VERDICT_COLORS } from "../components/ForestChecksCard";
import FilterBar, { FilterTags, SourceTag } from "../components/map/FilterBar";
import { Choice, LookPicker, MapPanel, matching, PanelGroup, PanelTabs, SwitchRow, ToggleList } from "../components/map/LayerPanel";
import { AacList, Actions, Facts, PLACE_ICONS, PlaceCard, StageSummary, TreeCard, TreeList } from "../components/map/PlaceSheet";
import Trail from "../components/map/Trail";
import { dec } from "../design/format";
import { fr } from "../i18n/fr";
import { useDesktop, useDesktopBleed, useDialog, useSystemInsets } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Txt } from "../design/ui";
import GabonFrame from "../web/GabonFrame";
import { hasGl } from "../web/glSupport";
import type { Camera, MapViewHandle } from "../web/mapTypes";
import TreeStand from "../web/TreeStand";
import { THIN_SCROLL } from "./ministry/StickyBand";
import TreeSheet from "./ministry/TreeSheet";
import { byNumber, PROVINCE_NAMES, provinceAt, mainGroup, provinceRegion, regionAround, STAGE_COLORS, stageCounts, STAGES, tally } from "../utils/places";
import { treeLabel } from "../utils/trees";
import { compactFr, toPolygons } from "../utils/geojson";
import { bboxFor, clusterPoints, regionForBox, zoomFor, ViewRegion } from "../utils/mapMath";

type Mode = "mine" | "group";
type MapTree = MyTree & { owner_name?: string | null };
type Verdict = "conforme" | "a_verifier" | "risque_deforestation" | "none";

const t = fr.map;

const GABON: Region = { latitude: -0.8, longitude: 11.6, latitudeDelta: 6.4, longitudeDelta: 6.4 };
const PREFS_KEY = "forestry:map-prefs-3";
/** Trees are written with their number from this span of longitude down. */
const CLOSE_SPAN = 0.1;
/** A press never brings the view closer than this (about 2 km). */
const CLOSEST_SPAN = 0.02;
/** Wider than this, a group opens its province first. */
const PROVINCE_SPAN = 3.5;
/** Trees nearer than this (about 10 m) cannot be told apart by zooming. */
const SAME_PLACE = 0.0001;
const FETCH_DEBOUNCE_MS = 450;
const VECTOR_KEYS = ["aac", "protected_areas", "logging_concessions", "mining_concessions"];
const VERDICTS: Verdict[] = ["conforme", "a_verifier", "risque_deforestation", "none"];

/** Stroke / fill per vector layer (legend swatches use the stroke). */
export const LAYER_STYLE: Record<string, { stroke: string; fill: string }> = {
  aac: { stroke: "#D4A017", fill: "rgba(212,160,23,0.20)" },
  protected_areas: { stroke: "#2E9E5B", fill: "rgba(46,158,91,0.18)" },
  logging_concessions: { stroke: "#B5651D", fill: "rgba(181,101,29,0.12)" },
  mining_concessions: { stroke: "#7E57C2", fill: "rgba(126,87,194,0.14)" },
};

/** Read by our own map (phone and web), unknown to the react-native-maps types. */
const gathered = (badge: number, parts?: { color: string; n: number }[], holds = false) => ({ badge, parts, holds });
const RAISED = { raised: true };
const partsOf = (items: TimberPosition[]) => stageCounts(items);
/** 2021: first year after the cut-off date of the EU regulation (31 December 2020). */
const LOSS_YEARS = [2001, 2011, 2021, 2024];
const NO_PICK = { org: [] as string[], species: [] as string[], kept: false };
/** The box itself shows the focus: the ring of the browser would be drawn inside it. */
const NO_RING = (Platform.OS === "web" ? { outlineStyle: "none" } : null) as TextStyle | null;
/** Adds or drops one kind; all of them chosen is the same as none. */
const flip = <T,>(list: T[], v: T, all: number): T[] => {
  const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  return next.length === all ? [] : next;
};
const hectares = (ha: number) => `${Math.round(ha).toLocaleString("fr-FR")} ha`;
type Past = { region: ViewRegion; camera: Camera | null; place: { feature?: MapFeatureDetail; project?: Project; tree?: TimberPosition; province?: string; gathered?: TimberPosition[] } };
const speciesOf = (tr: TimberPosition) => tr.species_common ?? tr.species_scientific_name;
type Block = { id: number; name: string; holder: string | null; province: string | null; ring: { latitude: number; longitude: number }[] };
/** Nearer than this on the screen, a chantier and a group of trees cannot both be pressed. */
const TOO_NEAR_PX = 64;

const mapCache = new Map<Mode, MapTree[]>();

interface Prefs {
  enabled: string[];
  mapType: MapType;
  projects: boolean;
}

const DEFAULT_PREFS: Prefs = {
  enabled: ["aac", "protected_areas"],
  mapType: hasGl() ? "terrain" : "standard",
  projects: true,
};

const PROJECT_COLORS = { chantier: "#C99A1E", open: "#1F6FB2" };

function projectPosition(p: Project): { latitude: number; longitude: number } | null {
  const latitude = p.latitude ?? p.aac_lat ?? null;
  const longitude = p.longitude ?? p.aac_lon ?? null;
  return latitude != null && longitude != null ? { latitude, longitude } : null;
}

type PointState =
  | { status: "loading"; lat: number; lon: number }
  | { status: "done"; lat: number; lon: number; checks: ForestChecks }
  | { status: "off" | "error"; lat: number; lon: number };

function verdictOf(tree: MapTree): Verdict {
  const v = tree.eudr_verdict;
  return v === "conforme" || v === "a_verifier" || v === "risque_deforestation" ? v : "none";
}

function isTouchScreen(): boolean {
  const nav = (globalThis as { navigator?: { maxTouchPoints?: number } }).navigator;
  return (nav?.maxTouchPoints ?? 0) > 0;
}

export default function MapScreen({
  onOpenProject,
  role,
}: { onOpenProject?: (p: Project) => void; role?: string } = {}) {
  // A company manager rarely scans: the team's scans come first. The Ministry
  // follows the trees of the national register, each at its stage.
  const initialMode: Mode = role === "company" ? "group" : "mine";
  const national = role === "admin";
  const showModes = !national;
  const desktop = useDesktop();
  useDesktopBleed();
  const contextDialog = useDialog(560);
  const th = useTheme();
  const styles = useStyles();
  const insets = useSystemInsets();
  const [projects, setProjects] = React.useState<Project[]>([]);
  const [project, setProject] = React.useState<Project | null>(null);
  React.useEffect(() => {
    let alive = true;
    listProjects()
      .then((rows) => {
        if (alive) setProjects(rows);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const [mode, setMode] = React.useState<Mode>(initialMode);
  const [trees, setTrees] = React.useState<MapTree[]>(() => mapCache.get(initialMode) ?? []);
  const [stems, setStems] = React.useState<TimberPositions | null>(null);
  const [opened, setOpened] = React.useState<TimberPosition | null>(null);
  const [tree, setTree] = React.useState<TimberPosition | null>(null);
  const [province, setProvince] = React.useState<string | null>(null);
  const [provinces, setProvinces] = React.useState<ProvinceSummary[]>([]);
  const [pick, setPick] = React.useState(NO_PICK);
  const [blocks, setBlocks] = React.useState<Record<number, Block>>({});
  const [since, setSince] = React.useState(LOSS_YEARS[0]);
  /** Kinds kept on the map; none chosen means all of them. Never kept from one visit to the next. */
  const [stages, setStages] = React.useState<RegistryStatus[]>([]);
  const [verdicts, setVerdicts] = React.useState<Verdict[]>([]);
  const [filterTab, setFilterTab] = React.useState<"org" | "species">("org");
  /** Typed in the search while the filters are open: the same box, looking among the choices. */
  const [find, setFind] = React.useState("");
  const searchRef = React.useRef<TextInput>(null);
  const [panel, setPanel] = React.useState<"layers" | "filters" | null>(null);
  const [together, setTogether] = React.useState<TimberPosition[] | null>(null);
  /** Views left behind, the last one first to come back. */
  const [past, setPast] = React.useState<Past[]>([]);
  const [loading, setLoading] = React.useState(() => national || !mapCache.has(initialMode));
  const [error, setError] = React.useState<string | null>(null);
  const [prefs, setPrefs] = React.useState<Prefs>(DEFAULT_PREFS);
  const [tiles, setTiles] = React.useState<MapTileLayer[]>([]);
  const [layers, setLayers] = React.useState<MapLayers | null>(null);
  const [fetching, setFetching] = React.useState(false);
  const lastFetch = React.useRef<{ box: [number, number, number, number]; zoom: number; key: string } | null>(null);
  const [region, setRegion] = React.useState<Region>(GABON);
  const [typing, setTyping] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<MapSearchResult[] | null>(null);
  const [feature, setFeature] = React.useState<MapFeatureDetail | null>(null);
  const [point, setPoint] = React.useState<PointState | null>(null);
  const [context, setContext] = React.useState<NationalContext | null>(null);
  const [contextOpen, setContextOpen] = React.useState(false);
  const mapRef = React.useRef<MapView>(null);
  /** A card is about to cover part of the map: the place is centred beside it. */
  const fly = (to: ViewRegion, ms = 900, beside = true) =>
    (mapRef.current as unknown as { animateToRegion: (r: ViewRegion, ms: number, beside: boolean) => void } | null)?.animateToRegion(to, ms, beside);
  /** Counts what was asked: an answer coming after another press is dropped. */
  const turn = React.useRef(0);
  const [notice, setNotice] = React.useState<string | null>(null);
  /** One place at a time: the card follows what was touched last. */
  const show = (next: { feature?: MapFeatureDetail; point?: PointState; project?: Project; tree?: TimberPosition; province?: string; gathered?: TimberPosition[] }) => {
    turn.current += 1;
    setFeature(next.feature ?? null);
    setPoint(next.point ?? null);
    setProject(next.project ?? null);
    setTree(next.tree ?? null);
    setProvince(next.province ?? null);
    setTogether(next.gathered ?? null);
  };
  const remember = () => {
    const camera = (mapRef.current as unknown as MapViewHandle | null)?.camera?.() ?? null;
    const place = { feature: feature ?? undefined, project: project ?? undefined, tree: tree ?? undefined, province: province ?? undefined, gathered: together ?? undefined };
    setPast((list) => [...list.slice(-19), { region, camera, place }]);
  };
  const goBack = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setPast(past.slice(0, -1));
    show(last.place);
    const map = mapRef.current as unknown as MapViewHandle | null;
    if (last.camera && map?.backTo) map.backTo(last.camera);
    else fly(last.region, 700, false);
  };
  const fetchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = React.useRef(0);
  const searchId = React.useRef(0);

  // --- preferences (layers, base map, filters) survive app restarts -------
  React.useEffect(() => {
    void AsyncStorage.getItem(PREFS_KEY)
      .then((raw) => {
        if (raw) setPrefs({ ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Prefs>) });
      })
      .catch(() => undefined);
  }, []);
  const updatePrefs = (patch: Partial<Prefs>) =>
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      void AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });

  // --- scans -----------------------------------------------------------------
  const loadTrees = React.useCallback(async (m: Mode) => {
    const cached = mapCache.get(m);
    if (cached) {
      setTrees(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const rows: MapTree[] = m === "mine" ? await listMyTrees(500) : await listGroupTrees(1000);
      const geo = rows.filter((tr) => tr.latitude != null && tr.longitude != null);
      mapCache.set(m, geo);
      setTrees(geo);
    } catch (err) {
      console.error("map trees failed", err);
      if (!mapCache.has(m)) setError(t.error);
    } finally {
      setLoading(false);
    }
  }, []);

  const keepBlocks = React.useCallback((data: MapLayers) => {
    const found = (data.layers.aac?.features ?? []).flatMap((f) => {
      const ring = toPolygons(f.geometry)[0];
      if (!ring || f.properties.id == null) return [];
      const middle = regionAround(ring);
      return [{
        id: Number(f.properties.id),
        name: String(f.properties.name ?? ""),
        holder: f.properties.holder ? String(f.properties.holder) : null,
        province: provinceAt(middle.latitude, middle.longitude),
        ring,
      }];
    });
    if (found.length) setBlocks((known) => ({ ...known, ...Object.fromEntries(found.map((b) => [b.id, b])) }));
  }, []);

  const loadStems = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStems(await getTimberPositions());
    } catch (err) {
      console.error("map register failed", err);
      setError(t.treesError);
    } finally {
      setLoading(false);
    }
  }, []);
  React.useEffect(() => {
    if (!national) return;
    getProvinces()
      .then(setProvinces)
      .catch(() => undefined);
    // The cards list the AACs even when their layer is hidden.
    getMapLayers({ zoom: 6, layers: ["aac"] })
      .then((data) => keepBlocks(data))
      .catch(() => undefined);
  }, [national, keepBlocks]);
  const reloadTrees = React.useCallback(() => (national ? loadStems() : loadTrees(mode)), [national, loadStems, loadTrees, mode]);
  React.useEffect(() => {
    void reloadTrees();
  }, [reloadTrees]);

  React.useEffect(() => {
    void getMapTiles()
      .then(setTiles)
      .catch(() => setTiles([]));
  }, []);

  // --- vector layers follow the viewport (debounced, last request wins) ----
  const enabledVectors = prefs.enabled.filter((k) => VECTOR_KEYS.includes(k));
  const enabledKey = enabledVectors.join(",");
  React.useEffect(() => {
    if (fetchTimer.current) clearTimeout(fetchTimer.current);
    fetchTimer.current = setTimeout(() => {
      const id = ++requestId.current;
      if (!enabledKey) {
        lastFetch.current = null;
        setLayers((prev) => (prev ? { ...prev, layers: {} } : prev));
        return;
      }
      const view = bboxFor(region, 0);
      const zoom = zoomFor(region);
      const last = lastFetch.current;
      if (
        last &&
        last.key === enabledKey &&
        Math.abs(last.zoom - zoom) < 0.9 &&
        view[0] >= last.box[0] &&
        view[1] >= last.box[1] &&
        view[2] <= last.box[2] &&
        view[3] <= last.box[3]
      ) {
        return;
      }
      const box = bboxFor(region, 1);
      const showTimer = setTimeout(() => {
        if (id === requestId.current) setFetching(true);
      }, 600);
      void getMapLayers({ zoom, bbox: box, layers: enabledKey.split(",") })
        .then((data) => {
          if (id === requestId.current) {
            lastFetch.current = { box, zoom, key: enabledKey };
            setLayers(data);
            keepBlocks(data);
          }
        })
        .catch((err) => console.error("map layers failed", err))
        .finally(() => {
          clearTimeout(showTimer);
          if (id === requestId.current) setFetching(false);
        });
    }, FETCH_DEBOUNCE_MS);
    return () => {
      if (fetchTimer.current) clearTimeout(fetchTimer.current);
    };
  }, [region, enabledKey, keepBlocks]);

  const shapes = React.useMemo(
    () =>
      Object.entries(layers?.layers ?? {}).flatMap(([layer, fc]) =>
        fc.features.flatMap((f, i) =>
          toPolygons(f.geometry).map((coordinates, j) => ({
            key: `${layer}-${String(f.properties.id ?? i)}-${j}`,
            layer,
            id: f.properties.id != null ? Number(f.properties.id) : null,
            title: f.properties.name ? String(f.properties.name) : (t.layerOne[layer] ?? layer),
            description: [f.properties.name ? t.layerOne[layer] : null, f.properties.holder ?? f.properties.subtitle].filter(Boolean).join(" · "),
            coordinates,
          })),
        ),
      ),
    [layers],
  );

  // --- search ----------------------------------------------------------------
  const onQuery = (text: string) => {
    setQuery(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const asked = ++searchId.current;
    if (text.trim().length < 2 && !/^\d$/.test(text.trim())) {
      setResults(null);
      return;
    }
    searchTimer.current = setTimeout(() => {
      void searchMap(text.trim())
        .then((rows) => asked === searchId.current && setResults(rows))
        .catch(() => asked === searchId.current && setResults([]));
    }, 300);
  };

  const goToResult = (r: MapSearchResult) => {
    if (r.layer !== "aac") remember();
    setResults(null);
    setQuery(r.name);
    if (r.layer === "aac" && r.id != null) return void openFeature("aac", r.id);
    if (r.west != null && r.south != null && r.east != null && r.north != null) {
      fly(regionForBox(r.west, r.south, r.east, r.north), 500);
    } else if (r.lat != null && r.lon != null) {
      fly(
        { latitude: r.lat, longitude: r.lon, latitudeDelta: 0.04, longitudeDelta: 0.04 },
        500,
      );
    }
    if (r.id != null && r.kind !== "tree") void openFeature(r.layer, r.id, false);
    if (r.kind === "tree") {
      const found = stems?.items.find((tr) => tr.tree_code === r.code);
      if (found) show({ tree: found });
    }
  };

  // --- interactions ------------------------------------------------------------
  const openFeature = async (layer: string, id: number, move = true) => {
    const asked = ++turn.current;
    try {
      const found = await getMapFeature(layer, id);
      if (asked !== turn.current) return;
      if (move) remember();
      show({ feature: found });
      setNotice(null);
      const outline = layer === "aac" && blocks[id] ? blocks[id].ring : (layers?.layers[layer]?.features ?? [])
        .filter((f) => Number(f.properties.id) === id)
        .flatMap((f) => toPolygons(f.geometry).flat());
      if (move && outline.length) fly(regionAround(outline, 1.25, CLOSEST_SPAN), 900);
      else if (move && found.lat != null && found.lon != null && found.area_ha) {
        const side = Math.max(CLOSEST_SPAN, (Math.sqrt(found.area_ha * 10000) / 111320) * 2);
        fly({ latitude: found.lat, longitude: found.lon, latitudeDelta: side, longitudeDelta: side }, 900);
      }
    } catch (err) {
      console.error("feature detail failed", err);
      if (asked === turn.current) setNotice(t.featureError);
    }
  };

  const runPointCheck = async (lat: number, lon: number) => {
    remember();
    show({ point: { status: "loading", lat, lon } });
    const asked = turn.current;
    const settle = (next: PointState) => asked === turn.current && setPoint(next);
    try {
      const checks = await checkMapPoint(lat, lon);
      settle(checks ? { status: "done", lat, lon, checks } : { status: "off", lat, lon });
    } catch (err) {
      console.error("point check failed", err);
      settle({ status: "error", lat, lon });
    }
  };

  const openProvince = (code: string) => {
    remember();
    show({ province: code });
    fly(provinceRegion(code), 900);
  };

  /** A tree never moves the map closer: it lights up where it stands and its card opens. */
  const openTree = (next: TimberPosition) => {
    if (!tree) remember();
    show({ tree: next });
    const map = mapRef.current as unknown as MapViewHandle | null;
    if (map?.reveal) map.reveal(next, true);
    else fly({ ...region, latitude: next.latitude, longitude: next.longitude }, 500);
  };

  const home = () => {
    show({});
    setPast([]);
    fly(GABON, 900, false);
  };

  /** One level at a time: country, province, AAC, then the trees standing at the same place. */
  const openGroup = (trees: TimberPosition[]) => {
    const near = mainGroup(trees);
    const middle = regionAround(near);
    const code = provinceAt(middle.latitude, middle.longitude);
    if (region.longitudeDelta > PROVINCE_SPAN && code && code !== province) return openProvince(code);
    const aacs = new Set(near.map((tr) => tr.aac_id));
    const only = aacs.size === 1 ? near[0].aac_id : null;
    if (only != null && feature?.id !== only && region.longitudeDelta > CLOSE_SPAN) return void openFeature("aac", only);
    const spread = Math.max(...near.flatMap((a) => [Math.abs(a.latitude - middle.latitude), Math.abs(a.longitude - middle.longitude)]));
    if (spread < SAME_PLACE || region.longitudeDelta < CLOSEST_SPAN * 1.3) {
      if (together?.length === trees.length && together[0] === trees[0]) return undefined;
      remember();
      show({ gathered: trees });
      return undefined;
    }
    remember();
    const wide = Math.min(CLOSE_SPAN / 2, region.longitudeDelta / 2);
    fly(regionAround(near, 1.5, Math.max(CLOSEST_SPAN, wide)), 700, carded);
    return undefined;
  };

  const onLongPress = (e: LongPressEvent) => {
    const { latitude, longitude } = e.nativeEvent.coordinate;
    void runPointCheck(latitude, longitude);
  };

  const locate = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const pos = await Location.getCurrentPositionAsync({});
      fly(
        { latitude: pos.coords.latitude, longitude: pos.coords.longitude, latitudeDelta: 0.05, longitudeDelta: 0.05 },
        500,
        carded,
      );
    } catch (err) {
      console.error("locate failed", err);
    }
  };

  const filtered = React.useMemo(
    () => trees.filter((tr) => !verdicts.length || verdicts.includes(verdictOf(tr))),
    [trees, verdicts],
  );

  const kept = React.useCallback(
    (tr: TimberPosition, skip?: "org" | "species" | "stage") =>
      (skip === "org" || !pick.org.length || pick.org.includes(tr.org_name ?? "")) &&
      (skip === "species" || !pick.species.length || pick.species.includes(speciesOf(tr) ?? "")) &&
      (skip === "stage" || !stages.length || stages.includes(tr.status)) &&
      (!pick.kept || tr.kept),
    [pick, stages],
  );
  const stage = React.useMemo(() => (stems?.items ?? []).filter((tr) => kept(tr)), [stems, kept]);
  /** Each list counts what is left by the other filters: a choice never leads to an empty map. */
  const choices = React.useMemo(() => {
    const items = stems?.items ?? [];
    // The order follows the whole register: a line never moves when it is pressed.
    const listed = (of: (tr: TimberPosition) => string | null | undefined, skip: "org" | "species"): Choice[] => {
      const left = new Map(tally(items.filter((tr) => kept(tr, skip)).map(of)).map((i) => [i.value, i.n]));
      return tally(items.map(of)).map(({ value }) => ({ value, n: left.get(value) ?? 0 }));
    };
    return {
      stages: stageCounts(items.filter((tr) => kept(tr, "stage"))),
      org: listed((tr) => tr.org_name, "org"),
      species: listed(speciesOf, "species"),
    };
  }, [stems, kept]);
  const toggle = (key: "org" | "species", value: string) =>
    setPick((p) => ({ ...p, [key]: p[key].includes(value) ? p[key].filter((v) => v !== value) : [...p[key], value] }));
  const narrowed = national ? pick.org.length + pick.species.length + stages.length > 0 || pick.kept : verdicts.length > 0;
  const drawing = React.useMemo(
    () => stage.map((tr) => ({ latitude: tr.latitude, longitude: tr.longitude, color: STAGE_COLORS[tr.status], standing: tr.status === "inventorie" })),
    [stage],
  );

  const fit = () => {
    const shown: { latitude?: number | null; longitude?: number | null }[] = national ? stage : filtered;
    if (shown.length === 0) {
      fly(GABON, 500, carded);
      return;
    }
    const lats = shown.map((tr) => tr.latitude as number);
    const lons = shown.map((tr) => tr.longitude as number);
    fly(
      regionForBox(Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats), 1.6),
      500,
      carded,
    );
  };

  const clusters = React.useMemo(
    () =>
      clusterPoints(
        filtered.map((tr) => ({ latitude: tr.latitude as number, longitude: tr.longitude as number, item: tr })),
        region,
      ),
    [filtered, region],
  );

  // The tree whose card is open always stands alone, never hidden in a group.
  const stemClusters = React.useMemo(() => {
    const groups = clusterPoints(
      stage.filter((tr) => tr.tree_code !== tree?.tree_code).map((tr) => ({ latitude: tr.latitude, longitude: tr.longitude, item: tr })),
      region,
      desktop ? (region.longitudeDelta < CLOSE_SPAN ? 30 : 16) : 8,
    );
    return tree ? [...groups, { key: "chosen", latitude: tree.latitude, longitude: tree.longitude, items: [tree] }] : groups;
  }, [stage, region, desktop, tree]);
  /** A chantier stands on the northern edge of its AAC, clear of the trees inside it. */
  const sites = React.useMemo(
    () =>
      projects.flatMap((p) => {
        const own = projectPosition(p);
        const ring = p.kind === "chantier" && p.aac_id != null ? blocks[p.aac_id]?.ring : undefined;
        if (!ring?.length) return own ? [{ project: p, at: own }] : [];
        const lons = ring.map((c) => c.longitude);
        return [{ project: p, at: { latitude: Math.max(...ring.map((c) => c.latitude)), longitude: (Math.min(...lons) + Math.max(...lons)) / 2 } }];
      }),
    [projects, blocks],
  );
  const { width: screenWidth } = useWindowDimensions();
  /** From afar a chantier falls on its own trees: their circle carries it, one mark and one press. */
  const holding = React.useMemo(() => {
    const out = new Map<string, Project[]>();
    if (!prefs.projects || region.longitudeDelta < CLOSE_SPAN) return out;
    const near = (region.longitudeDelta / screenWidth) * TOO_NEAR_PX;
    const groups = [...clusters, ...stemClusters].filter((c) => c.items.length > 1);
    for (const site of sites) {
      const away = (c: { latitude: number; longitude: number }) => Math.hypot(c.latitude - site.at.latitude, c.longitude - site.at.longitude);
      const [first] = groups.filter((c) => away(c) < near).sort((a, b) => away(a) - away(b));
      if (first) out.set(first.key, [...(out.get(first.key) ?? []), site.project]);
    }
    return out;
  }, [clusters, stemClusters, sites, region, screenWidth, prefs.projects]);
  const held = new Set([...holding.values()].flat().map((p) => p.id));
  const siteOf = (aac: number) => projects.find((p) => p.kind === "chantier" && p.aac_id === aac && p.status === "open");
  const openSite = (p: Project, at?: { latitude: number; longitude: number }) => {
    remember();
    show({ project: p });
    const ring = p.aac_id != null ? blocks[p.aac_id]?.ring : undefined;
    const spot = at ?? projectPosition(p);
    if (ring?.length) fly(regionAround(ring, 1.25, CLOSEST_SPAN), 900);
    else if (spot) fly({ ...spot, latitudeDelta: Math.max(0.06, region.latitudeDelta / 4), longitudeDelta: Math.max(0.06, region.longitudeDelta / 4) }, 900);
  };
  /** Scans of one stand are metres apart: their groups open further than those of the register. */
  const zoomOn = (c: { items: { latitude?: number | null; longitude?: number | null }[] }) => {
    remember();
    fly(regionAround(c.items as { latitude: number; longitude: number }[], 2, Math.max(0.001, Math.min(CLOSEST_SPAN, region.longitudeDelta / 3))), 600, carded);
  };
  const located = Object.values(stems?.counts ?? {}).reduce((sum, n) => sum + n, 0);

  const verdictCounts = React.useMemo(() => {
    const out: Record<Verdict, number> = { conforme: 0, a_verifier: 0, risque_deforestation: 0, none: 0 };
    for (const tr of trees) out[verdictOf(tr)] += 1;
    return out;
  }, [trees]);

  const toggleLayer = (key: string) =>
    updatePrefs({
      enabled: prefs.enabled.includes(key) ? prefs.enabled.filter((k) => k !== key) : [...prefs.enabled, key],
    });

  const openContext = async () => {
    setContextOpen(true);
    if (!context) {
      try {
        setContext(await getNationalContext());
      } catch (err) {
        console.error("national context failed", err);
      }
    }
  };

  const labelFor = (key: string) => t.layerNames[key] ?? layers?.labels[key] ?? key;
  const oneOf = (key: string) => t.layerOne[key] ?? labelFor(key);

  const filtering = panel === "filters";
  const typed = filtering ? find : query;
  /** Companies and species answering the search: a press filters the map by them. */
  const hits = (["org", "species"] as const).flatMap((key) =>
    national && typed.trim().length > 1 ? matching(choices[key], typed).slice(0, filtering ? 30 : 3).map((c) => ({ ...c, key })) : [],
  );
  const takeHit = (hit: { key: "org" | "species"; value: string }) => {
    toggle(hit.key, hit.value);
    if (filtering) {
      setFilterTab(hit.key);
      setFind("");
    } else onQuery("");
  };
  const submit = () => {
    if (hits.length && (filtering || results)) takeHit(hits[0]);
    else if (!filtering && results?.length) goToResult(results[0]);
  };
  const searchBox = (
    <>
      <View style={[styles.searchBox, desktop && styles.searchTall, (typing || filtering) && styles.searchOn]}>
        <Search size={18} color={filtering ? th.c.olive : th.c.muted} />
        <TextInput
          ref={searchRef}
          testID="map-search"
          style={[styles.searchInput, NO_RING]}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          value={typed}
          onChangeText={filtering ? setFind : onQuery}
          onSubmitEditing={submit}
          placeholder={filtering ? t.panel.find : national ? t.searchAll : t.searchPlaceholder}
          accessibilityLabel={filtering ? t.panel.find : national ? t.searchAll : t.searchPlaceholder}
          placeholderTextColor={th.c.muted}
          returnKeyType="search"
        />
        {typed ? (
          <TouchableOpacity testID="map-search-clear" onPress={() => (filtering ? setFind("") : onQuery(""))} accessibilityRole="button" accessibilityLabel={t.panel.clearSearch}>
            <X size={18} color={th.c.muted} />
          </TouchableOpacity>
        ) : null}
      </View>
      {results && !filtering ? (
        <ScrollView keyboardShouldPersistTaps="handled" style={[styles.results, THIN_SCROLL]} testID="map-search-results">
          {hits.map((hit) => {
            const on = pick[hit.key].includes(hit.value);
            return (
              <TouchableOpacity key={`${hit.key}-${hit.value}`} testID={`search-${hit.key}-${hit.value}`} style={styles.result} onPress={() => takeHit(hit)}>
                <SlidersHorizontal size={14} color={th.c.olive} />
                <View style={styles.flex}>
                  <Text style={styles.resultName} numberOfLines={1}>
                    {hit.value}
                  </Text>
                  <Text style={styles.dimSmall} numberOfLines={1}>
                    {`${hit.key === "org" ? t.panel.company : t.panel.species} · ${on ? t.panel.drop : t.panel.only(hit.n)}`}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
          {results.length + hits.length === 0 ? <Text style={styles.dim}>{t.noResults}</Text> : null}
          {results.map((r, i) => (
            <TouchableOpacity key={`${r.kind}-${r.id ?? r.name}-${i}`} testID={`search-result-${i}`} style={styles.result} onPress={() => goToResult(r)}>
              <View style={[styles.swatch, { backgroundColor: LAYER_STYLE[r.layer]?.stroke ?? th.c.olive }]} />
              <View style={styles.flex}>
                <Text style={styles.resultName} numberOfLines={1}>
                  {r.name}
                </Text>
                {r.subtitle ? (
                  <Text style={styles.dimSmall} numberOfLines={1}>
                    {r.subtitle}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
    </>
  );
  const modeSwitch = showModes ? (
        <View style={[styles.segment, desktop && styles.segmentNight]}>
          {(role === "company" ? (["group", "mine"] as Mode[]) : (["mine", "group"] as Mode[])).map((m) => (
            <TouchableOpacity
              key={m}
              testID={`mode-${m}`}
              style={[styles.segBtn, desktop && styles.segNight, mode === m && (desktop ? styles.segNightOn : styles.segBtnOn)]}
              onPress={() => setMode(m)}
              accessibilityState={{ selected: mode === m }}
            >
              <Text style={[styles.segText, mode === m && styles.segTextOn, desktop && styles.segTextNight]}>
                {m === "mine" ? (role === "company" ? t.mineScans : t.mine) : role === "company" ? t.team : t.group}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        ) : null;
  const placedProjects = projects.filter((p) => projectPosition(p) != null).length;
  const hint = Platform.OS === "web" && !isTouchScreen() ? t.rightClickHint : t.longPressHint;
  const layerChoices = (
    <>
      <PanelGroup title={t.baseMap}>
        <LookPicker
          looks={[
            ...(hasGl() ? ([["terrain", t.baseRelief]] as [string, string][]) : []),
            ["standard", t.baseStandard],
            ["hybrid", t.baseSatellite],
          ]}
          value={prefs.mapType}
          onPick={(value) => updatePrefs({ mapType: value as MapType })}
        />
      </PanelGroup>
      <PanelGroup title={t.vectorLayers}>
        {VECTOR_KEYS.map((key) => {
          const count = key === "aac" ? Object.keys(blocks).length || undefined : layers?.counts?.[key];
          return (
            <SwitchRow
              key={key}
              testID={`layer-${key}`}
              color={LAYER_STYLE[key].stroke}
              label={labelFor(key)}
              count={count}
              empty={key !== "aac" && layers != null && !count}
              on={prefs.enabled.includes(key)}
              onPress={() => toggleLayer(key)}
            />
          );
        })}
        <SwitchRow
          testID="layer-projects"
          color={PROJECT_COLORS.chantier}
          label={t.projectsLayer}
          count={placedProjects}
          on={prefs.projects}
          onPress={() => updatePrefs({ projects: !prefs.projects })}
        />
      </PanelGroup>
      <PanelGroup title={t.satellite}>
        {tiles.map((tl) => (
          <SwitchRow
            key={tl.key}
            testID={`layer-${tl.key}`}
            color={tl.key === "radd_alerts" && desktop && hasGl() ? "#E8894A" : "#E46699"}
            label={tl.label}
            on={prefs.enabled.includes(tl.key)}
            onPress={() => toggleLayer(tl.key)}
          />
        ))}
        {prefs.enabled.includes("tree_cover_loss") ? (
          <View style={styles.years}>
            <Txt variant="caption" tone="muted">
              {t.panel.lossSince}
            </Txt>
            {LOSS_YEARS.map((year) => (
              <TouchableOpacity
                key={year}
                testID={`loss-${year}`}
                onPress={() => setSince(year)}
                accessibilityRole="radio"
                accessibilityState={{ checked: since === year }}
                style={[styles.year, since === year && styles.yearOn]}
              >
                <Txt variant="caption" bold tone={since === year ? "onOlive" : "ink"}>
                  {year}
                </Txt>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {since === 2021 && prefs.enabled.includes("tree_cover_loss") ? (
          <Txt variant="caption" tone="muted" style={styles.bar}>
            {t.panel.cutoff}
          </Txt>
        ) : null}
        <Txt variant="caption" tone="muted" style={styles.bar}>
          {hint}
        </Txt>
      </PanelGroup>
      <TouchableOpacity
        testID="context-button"
        style={styles.panelLink}
        onPress={() => {
          setPanel(null);
          void openContext();
        }}
        accessibilityRole="button"
      >
        <ChartColumn size={18} color={th.c.olive} />
        <Txt variant="small" bold tone="olive" style={styles.flex}>
          {t.contextTitle}
        </Txt>
      </TouchableOpacity>
    </>
  );
  const found = (["org", "species"] as const).map((key) => ({ key, items: hits.filter((h) => h.key === key) })).filter((g) => g.items.length);
  const filterChoices =
    find.trim().length > 1 ? (
      <>
        {found.map((g) => (
          <PanelGroup key={g.key} title={g.key === "org" ? t.panel.companies : t.panel.speciesMany}>
            <ToggleList id={g.key} items={g.items} chosen={pick[g.key]} onToggle={(value) => takeHit({ key: g.key, value })} />
          </PanelGroup>
        ))}
        {found.length ? null : (
          <Text style={styles.dim} testID="filter-none">
            {t.noResults}
          </Text>
        )}
      </>
    ) : (
      <>
        <PanelTabs
          tabs={[
            { key: "org", label: t.panel.companies, used: pick.org.length },
            { key: "species", label: t.panel.speciesMany, used: pick.species.length },
          ]}
          value={filterTab}
          onPick={(key) => setFilterTab(key as "org" | "species")}
        />
        <View style={styles.keptRow}>
          <SwitchRow testID="kept-only" color={th.c.gold} label={t.panel.keptOnly} on={pick.kept} onPress={() => setPick((p) => ({ ...p, kept: !p.kept }))} />
        </View>
        <ToggleList key={filterTab} id={filterTab} items={choices[filterTab]} chosen={pick[filterTab]} onToggle={(value) => toggle(filterTab, value)} />
      </>
    );
  const openFilters = () => {
    setFind("");
    setResults(null);
    setPanel(filtering ? null : "filters");
    if (desktop && !filtering) searchRef.current?.focus();
  };
  /** One tag per choice, or one for the lot beyond two. */
  const tagsOf = (key: "org" | "species", many: (n: number) => string) =>
    pick[key].length > 2
      ? [{ key, label: many(pick[key].length), drop: () => setPick((p) => ({ ...p, [key]: [] })) }]
      : pick[key].map((value) => ({ key: `${key}-${value}`, label: value, drop: () => toggle(key, value) }));
  const tags = [
    ...tagsOf("org", t.panel.someCompanies),
    ...tagsOf("species", t.panel.someSpecies),
    ...(pick.kept ? [{ key: "kept", label: t.place.kept, drop: () => setPick((p) => ({ ...p, kept: false })) }] : []),
  ];
  const picks = pick.org.length + pick.species.length + Number(pick.kept);
  const inUse = picks + stages.length + verdicts.length;
  const resetFilters = () => {
    setPick(NO_PICK);
    setStages([]);
    setVerdicts([]);
  };
  const total = national ? located : trees.length;
  const shown: { latitude?: number | null; longitude?: number | null }[] = national ? stage : filtered;
  const inSight = shown.some(
    (tr) =>
      Math.abs((tr.latitude as number) - region.latitude) <= region.latitudeDelta / 2 &&
      Math.abs((tr.longitude as number) - region.longitude) <= region.longitudeDelta / 2,
  );
  const nothing =
    !narrowed || loading || inSight
      ? null
      : shown.length
        ? { text: t.bar.nothingHere, label: t.bar.seeThem, press: () => { remember(); fit(); } }
        : { text: t.bar.nothing, label: t.bar.clear, press: resetFilters };
  const blockSite = feature?.layer === "aac" ? siteOf(feature.id) : undefined;
  const inBlock = feature?.layer === "aac" ? stage.filter((tr) => tr.aac_id === feature.id) : [];
  const siblings = tree ? stage.filter((tr) => tr.aac_id === tree.aac_id && tr.aac_label === tree.aac_label).sort(byNumber) : [];
  const treeIndex = tree ? siblings.findIndex((tr) => tr.tree_code === tree.tree_code) : -1;
  const stepTree = (by: 1 | -1) => {
    if (siblings.length) openTree(siblings[(treeIndex + by + siblings.length) % siblings.length]);
  };
  const treesIn = (code: string) => stage.filter((tr) => provinceAt(tr.latitude, tr.longitude) === code);
  const provinceTrees = province ? treesIn(province) : [];
  const provinceFile = provinces.find((p) => p.code === province);
  const spot = tree ?? (project ? projectPosition(project) : null) ?? (point ? { latitude: point.lat, longitude: point.lon } : null) ?? (feature?.lat != null && feature.lon != null ? { latitude: feature.lat, longitude: feature.lon } : null);
  // Without a card, the trail still says over which province the map stands.
  const over = spot ?? (region.longitudeDelta < PROVINCE_SPAN ? region : null);
  const placeProvince = national ? (province ?? (over ? provinceAt(over.latitude as number, over.longitude as number) : null)) : null;
  const block = tree?.aac_id != null ? { id: tree.aac_id, name: tree.aac_label ?? "AAC" } : project?.aac_id != null ? { id: project.aac_id, name: project.aac_label ?? "AAC" } : feature ? { id: feature.id, name: feature.name ?? oneOf(feature.layer) } : null;
  const trail = [
    { key: "country", label: t.place.country, press: home },
    ...(placeProvince ? [{ key: "province", label: PROVINCE_NAMES[placeProvince], press: () => openProvince(placeProvince) }] : []),
    ...(block ? [{ key: "block", label: block.name, press: () => void openFeature(feature?.layer ?? "aac", block.id) }] : []),
    ...(tree ? [{ key: "tree", label: treeLabel(tree), press: () => openTree(tree) }] : []),
  ];
  const describeProvince = (code: string): [string, string] => [PROVINCE_NAMES[code], t.place.treesShort(treesIn(code).length)];
  const close = () => show({});
  const next = !national
    ? null
    : tree || project || point || together
      ? null
      : feature
        ? inBlock.length ? t.place.pickTree : null
        : placeProvince
          ? Object.values(blocks).some((b) => b.province === placeProvince) ? t.place.pickBlock : null
          : t.place.pickProvince;
  /** What was opened last is put away first. */
  const putAway = () => {
    if (panel) setPanel(null);
    else if (results) setResults(null);
    else if (tree || feature || province || project || point || together) close();
  };
  const away = React.useRef(putAway);
  away.current = putAway;
  React.useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return undefined;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && away.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const filterFoot = (
    <>
      <TouchableOpacity
        testID="filters-see"
        disabled={!shown.length}
        onPress={() => {
          setPanel(null);
          if (!inSight) {
            remember();
            fit();
          }
        }}
        accessibilityRole="button"
        style={[styles.see, !shown.length && styles.seeOff]}
      >
        <Txt variant="small" bold tone={shown.length ? "onOlive" : "muted"}>
          {shown.length ? t.bar.see(shown.length) : t.bar.nothing}
        </Txt>
      </TouchableOpacity>
      {inUse ? (
        <TouchableOpacity testID="filters-clear" onPress={resetFilters} accessibilityRole="button" style={styles.clear}>
          <Txt variant="small" bold tone="olive">
            {t.bar.clear}
          </Txt>
        </TouchableOpacity>
      ) : null}
    </>
  );
  const bar = (
    <FilterBar
      figure={loading && total === 0 ? "–" : String(narrowed ? shown.length : total)}
      unit={narrowed ? t.bar.treesOf(national ? (stems?.items.length ?? 0) : trees.length) : t.bar.trees(total)}
      before={desktop ? modeSwitch : null}
      source={national ? { name: t.bar.source, of: t.bar.sourceOf, note: t.bar.sourceNote } : undefined}
      chips={
        national
          ? choices.stages.map((c) => ({ key: c.stage, testID: `stage-${c.stage}`, color: c.color, label: fr.timber.stages[c.stage], n: stems ? c.n : undefined }))
          : VERDICTS.map((v) => ({ key: v, testID: `verdict-${v}`, color: v === "none" ? th.c.olive : VERDICT_COLORS[v], label: t.verdictShort[v], n: verdictCounts[v] }))
      }
      chosen={national ? stages : verdicts}
      onToggle={(key) => (national ? setStages((list) => flip(list, key as RegistryStatus, STAGES.length)) : setVerdicts((list) => flip(list, key as Verdict, VERDICTS.length)))}
      more={national ? { count: picks, open: filtering, press: openFilters } : undefined}
    />
  );
  const carded = Boolean(tree || feature || province || project || point || together);

  return (
    <View style={styles.container}>
      {desktop ? null : (
        <View style={styles.top}>
          {filtering ? <View style={styles.searchGap} /> : searchBox}
          {modeSwitch}
        </View>
      )}

      {error && total === 0 ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity onPress={() => void reloadTrees()}>
            <Text style={styles.link}>{fr.common.retry}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[styles.mapWrap, desktop && styles.mapWrapDesktop]}>
          <MapView
            ref={mapRef}
            style={styles.flex}
            initialRegion={GABON}
            mapType={prefs.mapType}
            onPress={putAway}
            onRegionChangeComplete={setRegion}
            onLongPress={onLongPress}
            showsUserLocation
            toolbarEnabled={false}
            testID="map-view"
          >
            {desktop ? <GabonFrame active={province} onPress={national ? openProvince : undefined} describe={describeProvince} /> : null}
            {national ? <TreeStand stems={drawing} /> : null}
            {tiles
              .filter((tl) => prefs.enabled.includes(tl.key))
              .map((tl) => (
                <UrlTile
                  key={tl.key}
                  urlTemplate={tl.key === "tree_cover_loss" && since > LOSS_YEARS[0] ? `${tl.url}&start_year=${since}` : tl.url}
                  maximumZ={12}
                  zIndex={1}
                  opacity={1}
                  {...{ hue: tl.key === "radd_alerts" ? 60 : 0 }}
                />
              ))}
            {shapes
              .filter((shape) => prefs.enabled.includes(shape.layer))
              .map((shape) => (
                <Polygon
                  key={shape.key}
                  coordinates={shape.coordinates}
                  strokeColor={LAYER_STYLE[shape.layer]?.stroke ?? th.c.olive}
                  fillColor={LAYER_STYLE[shape.layer]?.fill ?? "rgba(212,160,23,0.15)"}
                  strokeWidth={shape.layer === "aac" ? 3 : 1.5}
                  zIndex={shape.layer === "aac" ? 4 : 2}
                  tappable
                  {...{ title: shape.title, description: shape.description }}
                  onPress={() => shape.id != null && void openFeature(shape.layer, shape.id)}
                />
              ))}
            {clusters.map((c) =>
              c.items.length === 1 ? (
                <Marker
                  key={`tree-${c.items[0].id}`}
                  coordinate={{ latitude: c.latitude, longitude: c.longitude }}
                  title={
                    mode === "group"
                      ? (c.items[0].owner_name ?? t.unknownMember)
                      : (c.items[0].species_scientific_name ?? t.unknownSpecies)
                  }
                  description={
                    [
                      c.items[0].measured_dbh_cm != null ? `Ø ${dec(c.items[0].measured_dbh_cm)} cm` : null,
                      c.items[0].co2e_kg != null ? `${dec(c.items[0].co2e_kg / 1000)} t CO₂e` : null,
                      c.items[0].eudr_verdict ? t.verdicts[c.items[0].eudr_verdict] : null,
                    ]
                      .filter((p): p is string => p != null)
                      .join(" · ") || undefined
                  }
                  pinColor={c.items[0].eudr_verdict ? VERDICT_COLORS[c.items[0].eudr_verdict] : th.c.olive}
                  zIndex={10}
                />
              ) : (
                <Marker
                  key={`cluster-${c.key}`}
                  testID="cluster"
                  {...gathered(c.items.length, undefined, holding.has(c.key))}
                  coordinate={{ latitude: c.latitude, longitude: c.longitude }}
                  title={t.gathered(c.items.length)}
                  description={holding.has(c.key) ? t.holds(holding.get(c.key)?.length ?? 1) : undefined}
                  zIndex={10}
                  onPress={() => zoomOn(c)}
                >
                  <View style={styles.cluster}>
                    <Text style={styles.clusterText}>{c.items.length}</Text>
                  </View>
                </Marker>
              ),
            )}
            {stemClusters.map((c) =>
              c.items.length === 1 ? (
                <Marker
                  key={`stem-${c.items[0].tree_code}`}
                  testID={`stem-${c.items[0].tree_code}`}
                  coordinate={{ latitude: c.latitude, longitude: c.longitude }}
                  title={[treeLabel(c.items[0]), c.items[0].species_common ?? c.items[0].species_scientific_name].filter(Boolean).join(" · ")}
                  description={[fr.timber.stageOne[c.items[0].status], c.items[0].aac_label, c.items[0].org_name].filter(Boolean).join(" · ")}
                  pinColor={STAGE_COLORS[c.items[0].status]}
                  {...{
                    tag: region.longitudeDelta < CLOSE_SPAN ? (c.items[0].painted_number ?? undefined) : undefined,
                    selected: tree?.tree_code === c.items[0].tree_code,
                  }}
                  zIndex={tree?.tree_code === c.items[0].tree_code ? 20 : 10}
                  onPress={() => openTree(c.items[0])}
                />
              ) : (
                <Marker
                  key={`stems-${c.key}`}
                  testID="stem-cluster"
                  {...gathered(c.items.length, partsOf(c.items), holding.has(c.key))}
                  coordinate={{ latitude: c.latitude, longitude: c.longitude }}
                  title={t.gathered(c.items.length)}
                  description={holding.has(c.key) ? t.holds(holding.get(c.key)?.length ?? 1) : undefined}
                  zIndex={10}
                  onPress={() => openGroup(c.items)}
                >
                  <View style={styles.cluster}>
                    <Text style={styles.clusterText}>{c.items.length}</Text>
                  </View>
                </Marker>
              ),
            )}
            {prefs.projects
              ? sites.map(({ project: p, at: position }) => {
                  if (held.has(p.id)) return null;
                  const chantier = p.kind === "chantier";
                  return (
                    <Marker
                      key={`project-${p.id}`}
                      testID={`project-pin-${p.id}`}
                      {...RAISED}
                      coordinate={position}
                      title={p.title}
                      description={chantier ? fr.home.kindChantier : fr.home.kindOpen}
                      pinColor={chantier ? PROJECT_COLORS.chantier : PROJECT_COLORS.open}
                      zIndex={12}
                      onPress={() => openSite(p, position)}
                    />
                  );
                })
              : null}
            {point ? (
              <Marker
                coordinate={{ latitude: point.lat, longitude: point.lon }}
                pinColor={point.status === "done" ? VERDICT_COLORS[point.checks.verdict] : th.c.muted}
                zIndex={11}
              />
            ) : null}
          </MapView>

          {desktop || !carded ? bar : null}
          {panel !== "filters" && (desktop || !carded) ? (
            <FilterTags tags={tags} onClear={inUse > 1 ? resetFilters : undefined} hint={nothing} shifted={carded} />
          ) : null}
          {desktop ? (
            <Trail steps={trail} next={next} onBack={past.length ? goBack : undefined} />
          ) : past.length ? (
            <TouchableOpacity testID="map-back" style={styles.backPill} onPress={goBack} accessibilityRole="button" accessibilityLabel={t.place.backHint}>
              <ArrowLeft size={18} color="#12301C" />
              <Text style={styles.backText}>{t.place.back}</Text>
            </TouchableOpacity>
          ) : null}
          <View style={styles.tools}>
            {(
              [
                { id: "legend-button", label: t.layers, Icon: Layers, press: () => setPanel(panel === "layers" ? null : "layers"), on: panel === "layers" },
                { id: "locate-button", label: t.locate, Icon: Crosshair, press: () => void locate() },
                national
                  ? desktop
                    ? null
                    : { id: "home-button", label: t.home, Icon: Maximize, press: home }
                  : { id: "fit-button", label: t.fit, Icon: Maximize, press: fit },
              ] as ({ id: string; label: string; Icon: typeof Layers; press: () => void; on?: boolean } | null)[]
            ).map((tool) =>
              tool ? (
                <TouchableOpacity
                  key={tool.id}
                  testID={tool.id}
                  style={[styles.tool, !desktop && styles.toolPhone, tool.on && styles.toolOn]}
                  {...({ title: tool.label } as object)}
                  onPress={tool.press}
                  accessibilityRole="button"
                  accessibilityLabel={tool.label}
                >
                  <tool.Icon size={20} color={tool.on ? "#12301C" : "#FFFFFF"} />
                </TouchableOpacity>
              ) : null,
            )}
          </View>

          {notice ? (
            <TouchableOpacity style={styles.loadingBadge} onPress={() => setNotice(null)} testID="map-notice" accessibilityRole="alert">
              <Text style={styles.loadingText}>{notice}</Text>
            </TouchableOpacity>
          ) : loading || fetching ? (
            <View style={styles.loadingBadge}>
              <ActivityIndicator color={th.c.olive} size="small" />
              <Text style={styles.loadingText}>{loading ? fr.common.openingMap : t.updating}</Text>
            </View>
          ) : null}

          {desktop && filtering ? null : tree ? (
            <TreeCard
              tree={tree}
              position={[treeIndex, treeIndex < 0 ? 0 : siblings.length]}
              onStep={stepTree}
              onOpen={() => setOpened(tree)}
              onBlock={tree.aac_id != null ? () => void openFeature("aac", tree.aac_id as number) : undefined}
              onClose={close}
            />
          ) : together ? (
            <PlaceCard testID="group-card" closeID="group-close" color={th.c.gold} kind={t.place.group} title={t.place.trees(together.length)} onClose={close}>
              <TreeList trees={together} onPick={openTree} />
            </PlaceCard>
          ) : province ? (
            <PlaceCard testID="province-card" closeID="province-close" color={th.c.gold} kind={t.place.province} title={PROVINCE_NAMES[province]} onClose={close}>
              {provinceFile ? (
                <Facts
                  rows={[
                    [t.place.surface, hectares(provinceFile.surface_ha)],
                    [t.place.titles, String(provinceFile.titles)],
                    [t.place.organisations, String(provinceFile.organisations)],
                  ]}
                />
              ) : null}
              <StageSummary trees={provinceTrees} />
              <AacList
                items={Object.values(blocks)
                  .filter((b) => b.province === province)
                  .map((b) => ({ ...b, trees: stage.filter((tr) => tr.aac_id === b.id).length, site: Boolean(siteOf(b.id)) }))}
                onPick={(id) => void openFeature("aac", id)}
              />
            </PlaceCard>
          ) : project ? (
            <PlaceCard
              testID="project-sheet"
              closeID="project-close"
              color={project.kind === "chantier" ? PROJECT_COLORS.chantier : PROJECT_COLORS.open}
              kind={`${project.kind === "chantier" ? fr.home.kindChantier : fr.home.kindOpen} · ${t.projectStatus[project.status] ?? project.status}`}
              title={project.title}
              onClose={close}
            >
              <Facts
                rows={[
                  ["AAC", project.aac_label],
                  [t.company, project.company_name],
                  [t.titleRef, project.title_ref],
                  [t.area, project.aac_surface_ha != null ? hectares(project.aac_surface_ha) : null],
                  [
                    t.projectsSection,
                    project.kind === "chantier" && project.registry_trees
                      ? fr.home.chantierProgress(project.registry_scanned ?? 0, project.registry_trees)
                      : `${fr.home.participants(project.participant_count)} · ${t.scansCount(project.scan_count)}`,
                  ],
                ]}
              />
              <Actions
                items={[
                  onOpenProject ? { id: "project-open", label: t.openProject, Icon: PLACE_ICONS.site, press: () => onOpenProject(project), main: true } : null,
                  project.aac_id != null ? { id: "project-block", label: t.place.seeBlock, Icon: PLACE_ICONS.trees, press: () => void openFeature("aac", project.aac_id as number) } : null,
                ]}
              />
            </PlaceCard>
          ) : feature ? (
            <PlaceCard
              testID="feature-sheet"
              closeID="feature-close"
              color={LAYER_STYLE[feature.layer]?.stroke ?? th.c.olive}
              kind={oneOf(feature.layer)}
              title={feature.name ?? oneOf(feature.layer)}
              onClose={close}
            >
              <Facts
                rows={[
                  [t.area, feature.area_ha != null ? hectares(feature.area_ha) : null],
                  [t.holder, feature.holder],
                  ...Object.entries({ ...(feature.attrs ?? {}), status: feature.status, title_ref: feature.title_ref })
                    .filter(([k, v]) => t.attrLabels[k] && v != null && v !== "")
                    .slice(0, 5)
                    .map(([k, v]): [string, string] => [
                      t.attrLabels[k],
                      k === "status" && feature.layer === "aac" ? (fr.titles.aacStatus[String(v)] ?? String(v)) : String(v),
                    ]),
                ]}
              />
              {feature.layer === "aac" && national ? <StageSummary trees={inBlock} /> : null}
              <Actions
                items={[
                  blockSite ? { id: "feature-site", label: t.place.seeSite, Icon: PLACE_ICONS.site, press: () => openSite(blockSite) } : null,
                  feature.lat != null && feature.lon != null
                    ? { id: "feature-check", label: t.checkHere, Icon: PLACE_ICONS.check, press: () => void runPointCheck(feature.lat as number, feature.lon as number) }
                    : null,
                ]}
              />
              <TreeList trees={inBlock} onPick={openTree} />
            </PlaceCard>
          ) : point ? (
            <PlaceCard
              testID="point-sheet"
              closeID="point-close"
              color={point.status === "done" ? VERDICT_COLORS[point.checks.verdict] : th.c.muted}
              kind={`${dec(point.lat, 4)} ; ${dec(point.lon, 4)}`}
              title={t.pointCheck}
              onClose={close}
            >
              {point.status === "loading" ? (
                <View style={styles.rowCenter}>
                  <ActivityIndicator color={th.c.olive} />
                  <Text style={styles.dim}>{t.checking}</Text>
                </View>
              ) : point.status === "done" ? (
                <ForestChecksCard checks={point.checks} />
              ) : (
                <Text style={styles.dim}>{point.status === "off" ? t.gfwOff : t.checkFailed}</Text>
              )}
            </PlaceCard>
          ) : null}

          {desktop ? <View style={styles.searchDesktop}>{searchBox}</View> : null}
          {panel === "layers" ? (
            <MapPanel testID="legend-sheet" title={t.layers} side="layers" onClose={() => setPanel(null)}>
              {layerChoices}
            </MapPanel>
          ) : panel === "filters" ? (
            <MapPanel testID="filter-sheet" title={t.bar.filter} mark={<SourceTag name={t.bar.source} />} side="filters" onClose={() => setPanel(null)} top={desktop ? null : searchBox} foot={filterFoot}>
              {filterChoices}
            </MapPanel>
          ) : null}
        </View>
      )}

      {opened ? <TreeSheet tree={opened} onClose={() => setOpened(null)} /> : null}

      <Modal visible={contextOpen} transparent={desktop} animationType={contextDialog.animation} onRequestClose={() => setContextOpen(false)}>
        <View style={[styles.flex, contextDialog.backdrop, desktop && styles.dim50]}>
        <ScrollView
          style={[styles.modal, desktop && styles.modalDesktop, contextDialog.sheet]}
          contentContainerStyle={[styles.modalContent, { paddingTop: th.space.xl + insets.top, paddingBottom: th.space.xl + insets.bottom }]}
          testID="context-modal"
        >
          <Text style={styles.legendTitle}>{t.contextTitle}</Text>
          {!context ? (
            <ActivityIndicator color={th.c.olive} />
          ) : (
            <>
              {context.highlights.map((h) => (
                <View key={h.key} style={styles.kv}>
                  <Text style={styles.kvLabel}>{h.label}</Text>
                  <Text style={styles.kvValue}>{`${compactFr(h.value)} ${h.unit}`}</Text>
                </View>
              ))}
              <Text style={styles.section}>{t.drivers(context.emissions_latest_year)}</Text>
              {context.emissions_by_driver.slice(0, 5).map((d) => (
                <View key={d.driver} style={styles.kv}>
                  <Text style={styles.kvLabel}>{d.label}</Text>
                  <Text style={styles.kvValue}>
                    {d.latest_share != null ? `${dec(d.latest_share * 100)} %` : "—"}
                  </Text>
                </View>
              ))}
              <Text style={styles.dimSmall}>{t.contextSource}</Text>
            </>
          )}
          <TouchableOpacity testID="context-close" onPress={() => setContextOpen(false)}>
            <Text style={styles.link}>{t.close}</Text>
          </TouchableOpacity>
        </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  container: { flex: 1, backgroundColor: th.c.bg },
  flex: { flex: 1, minWidth: 0 },
  panelLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 44,
    marginTop: th.space.lg,
    borderTopWidth: 1,
    borderTopColor: th.c.line,
    paddingTop: th.space.md,
  },
  bar: { paddingHorizontal: th.space.sm, paddingBottom: th.space.xs },
  years: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingHorizontal: th.space.sm, paddingVertical: 4 },
  year: { minHeight: 30, justifyContent: "center", paddingHorizontal: 9, borderRadius: 8, borderWidth: 1, borderColor: th.c.line },
  yearOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  mapWrapDesktop: { marginTop: 0 },
  see: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: th.c.olive },
  seeOff: { backgroundColor: th.c.surface2 },
  clear: { minHeight: 44, justifyContent: "center", paddingHorizontal: th.space.sm },
  tools: { position: "absolute", right: 12, top: 12, borderRadius: 14, padding: 4, gap: 4, borderWidth: 1, backgroundColor: "rgba(12,34,21,0.94)", borderColor: "rgba(227,198,106,0.38)" },
  tool: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  toolPhone: { width: 44, height: 44 },
  toolOn: { backgroundColor: "#E3C66A" },
  /** The search has moved into the sheet: its place is kept, or the map would jump. */
  searchGap: { height: 36 },
  keptRow: { marginTop: -8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: th.c.line },
  searchTall: { height: 42 },
  searchDesktop: { position: "absolute", left: 16, top: 12, width: 348, gap: 4 },
  backPill: { position: "absolute", left: 12, top: 12, flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: "#E3C66A" },
  backText: { color: "#12301C", fontSize: 15, fontFamily: th.fonts.bodyBold },
  segmentNight: { backgroundColor: "transparent", borderWidth: 0, padding: 0, marginRight: 6 },
  segNight: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", height: 36, justifyContent: "center", paddingHorizontal: 10 },
  segNightOn: { backgroundColor: "rgba(255,255,255,0.16)" },
  segTextNight: { color: "#FFFFFF" },
  dim50: { backgroundColor: "rgba(0,0,0,0.5)" },
  modalDesktop: { flexGrow: 0, flexShrink: 1, flexBasis: "auto" },
  top: { paddingHorizontal: th.space.lg, paddingTop: th.space.sm, gap: th.space.xs, zIndex: 20 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    backgroundColor: th.c.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: th.c.line,
    paddingHorizontal: th.space.lg,
  },
  searchOn: { borderColor: th.c.olive },
  searchInput: { flex: 1, color: th.c.ink, fontSize: 15, fontFamily: th.fonts.body, paddingVertical: th.space.sm },
  results: {
    flexGrow: 0,
    maxHeight: 440,
    backgroundColor: th.c.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.xs,
  },
  result: { flexDirection: "row", alignItems: "center", gap: th.space.sm, padding: th.space.sm },
  resultName: { color: th.c.ink, fontSize: 15, fontFamily: th.fonts.bodyBold },
  segment: {
    flexDirection: "row",
    backgroundColor: th.c.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.xs,
    gap: th.space.xs,
  },
  segBtn: { flex: 1, paddingVertical: th.space.xs, borderRadius: 8, alignItems: "center" },
  segBtnOn: { backgroundColor: th.c.surface2 },
  segText: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.bodyBold },
  segTextOn: { color: th.c.olive, fontFamily: th.fonts.bodyBold },
  mapWrap: { flex: 1, position: "relative", marginTop: th.space.xs },
  cluster: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 6,
    backgroundColor: "rgba(212,160,23,0.95)",
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  clusterText: { color: th.c.onOlive, fontFamily: th.fonts.bodyBold, fontSize: 12 },
  loadingBadge: {
    position: "absolute",
    top: 64,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    backgroundColor: "rgba(24,36,32,0.92)",
    borderRadius: 20,
    paddingVertical: th.space.xs,
    paddingHorizontal: th.space.lg,
  },
  loadingText: { color: "#FFFFFF", fontSize: 12, fontFamily: th.fonts.bodyBold },
  rowCenter: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  dim: { color: th.c.muted, fontSize: 15, fontFamily: th.fonts.body },
  dimSmall: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: th.space.lg },
  error: { color: th.c.risk, fontSize: 15, fontFamily: th.fonts.body },
  link: { color: th.c.olive, fontSize: 15, fontFamily: th.fonts.bodyBold, marginTop: th.space.sm },
  legendTitle: { color: th.c.ink, fontSize: 26, fontFamily: th.fonts.bodyBold },
  section: { color: th.c.olive, fontSize: 15, fontFamily: th.fonts.bodyBold, marginTop: th.space.lg },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  modal: { flex: 1, backgroundColor: th.c.bg },
  modalContent: { padding: th.space.xl, gap: th.space.sm },
  kv: { flexDirection: "row", justifyContent: "space-between", gap: th.space.lg },
  kvLabel: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body, flexShrink: 1 },
  kvValue: { color: th.c.ink, fontSize: 12, fontFamily: th.fonts.bodyBold, flexShrink: 1, textAlign: "right" },
}));
