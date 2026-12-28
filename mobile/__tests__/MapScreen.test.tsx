import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: -0.5, longitude: 11.2 } })),
}));

const mockMapProps: { current: any } = { current: null };
const mockAnimate = jest.fn();

jest.mock("react-native-maps", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  const MapView = ReactLib.forwardRef((props: any, ref: any) => {
    mockMapProps.current = props;
    ReactLib.useImperativeHandle(ref, () => ({ animateToRegion: mockAnimate }));
    return ReactLib.createElement(View, { testID: props.testID }, props.children);
  });
  const leaf = (name: string) => (props: any) =>
    ReactLib.createElement(View, { testID: props.testID ?? name, ...props }, props.children);
  return {
    __esModule: true,
    default: MapView,
    Marker: leaf("marker"),
    Polygon: leaf("polygon"),
    UrlTile: leaf("url-tile"),
  };
});

const mockSquare = [[[11, -1], [12, -1], [12, 0], [11, -1]]];

let mockDesktop = false;
jest.mock("../src/web/DesktopFrame", () => ({
  ...jest.requireActual("../src/web/DesktopFrame"),
  useDesktop: () => mockDesktop,
}));

jest.mock("../src/api/client", () => ({
  listMyTrees: jest.fn(async () => [
    { id: 1, latitude: -0.2, longitude: 11.5, eudr_verdict: "conforme", co2e_kg: 5400, measured_dbh_cm: 62 },
    { id: 2, latitude: -0.2001, longitude: 11.5001, eudr_verdict: "risque_deforestation" },
    { id: 3, latitude: 1.6, longitude: 13.2, eudr_verdict: null },
  ]),
  listGroupTrees: jest.fn(async () => []),
  getMapTiles: jest.fn(async () => [
    { key: "tree_cover_loss", label: "Perte de couvert", url: "https://t/{z}/{x}/{y}.png", source: "UMD" },
  ]),
  getMapLayers: jest.fn(async (params: { layers: string[] }) => ({
    labels: { aac: "AAC", protected_areas: "Aires protégées (WDPA)" },
    counts: { protected_areas: 61 },
    layers: Object.fromEntries(
      params.layers.map((k) => [
        k,
        {
          type: "FeatureCollection",
          features:
            k === "protected_areas"
              ? [{ type: "Feature", geometry: { type: "Polygon", coordinates: mockSquare }, properties: { id: 5, name: "Lopé" } }]
              : [],
        },
      ]),
    ),
  })),
  getMapFeature: jest.fn(async () => ({
    id: 5,
    layer: "protected_areas",
    name: "Parc national de la Lopé",
    area_ha: 491291,
    lat: -0.5,
    lon: 11.5,
    attrs: { desig: "Parc national", iucn_cat: "II" },
  })),
  searchMap: jest.fn(async () => [
    { kind: "gfw", layer: "protected_areas", id: 5, name: "Parc national de la Lopé", subtitle: "Parc national", lat: -0.5, lon: 11.5, west: 11, south: -1, east: 12, north: 0 },
  ]),
  getNationalContext: jest.fn(async () => ({
    country: "Gabon",
    source: "GFW",
    highlights: [{ key: "primary_forest_2001", label: "Forêt primaire humide 2001", value: 22669515, unit: "ha" }],
    emissions_by_year: [],
    emissions_latest_year: 2025,
    emissions_by_driver: [{ driver: "Logging", label: "Exploitation forestière", latest_co2e_mg: 1, latest_share: 0.117 }],
    provinces: [],
  })),
  checkMapPoint: jest.fn(async () => ({ verdict: "a_verifier", flags: ["aire_protegee"], protected_area: "Lopé" })),
  getTimberPositions: jest.fn(async () => ({
    counts: { inventorie: 1, abattu: 2 },
    items: [
      { tree_code: "A1", painted_number: "12", species_common: "Okoumé", status: "inventorie", kept: false, org_name: "Bois du Haut-Ogooué", latitude: 1.2, longitude: 13.1 },
      { tree_code: "A2", painted_number: "13", species_common: "Moabi", status: "abattu", kept: false, org_name: "Bois du Haut-Ogooué", latitude: -2.9, longitude: 11.0 },
      { tree_code: "A3", painted_number: "14", species_common: "Azobé", status: "abattu", kept: false, org_name: "Bois du Haut-Ogooué", latitude: -2.9001, longitude: 11.0001 },
    ],
  })),
  getProvinces: jest.fn(async () => [{ code: "GA-9", name: "Woleu-Ntem", organisations: 1, titles: 2, surface_ha: 40000, aacs: 1 }]),
  getTimberSheet: jest.fn(() => new Promise(() => undefined)),
  listProjects: jest.fn(async () => [
    {
      id: 7, title: "Chantier AAC 2026-1", kind: "chantier", status: "open", latitude: null, longitude: null,
      aac_lat: -0.6, aac_lon: 12.1, aac_label: "PILOTE-AAC 2026-1", company_name: "Bois du Haut-Ogooué", title_ref: "CFAD-07", aac_surface_ha: 2500, registry_trees: 9, registry_scanned: 4,
      participant_count: 2, scan_count: 4,
    },
    {
      id: 8, title: "Cartographie du Moabi", kind: "participatif", status: "open", latitude: 0.4, longitude: 9.5,
      participant_count: 3, scan_count: 11,
    },
    { id: 9, title: "Sans position", kind: "participatif", status: "open", latitude: null, longitude: null, participant_count: 0, scan_count: 0 },
  ]),
}));

import * as client from "../src/api/client";
import MapScreen from "../src/screens/MapScreen";

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  mockDesktop = false;
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

const settle = async () => {
  await act(async () => {
    jest.advanceTimersByTime(600);
  });
};

describe("MapScreen (fluid map)", () => {
  it("fetches only the visible area, simplified for the zoom", async () => {
    render(<MapScreen />);
    await settle();
    const params = (client.getMapLayers as jest.Mock).mock.calls.at(-1)[0];
    expect(params.layers).toEqual(["aac", "protected_areas"]);
    expect(params.bbox).toHaveLength(4);
    expect(params.zoom).toBeGreaterThan(5);
    act(() =>
      mockMapProps.current.onRegionChangeComplete({ latitude: -0.2, longitude: 11.5, latitudeDelta: 0.1, longitudeDelta: 0.1 }),
    );
    await settle();
    expect((client.getMapLayers as jest.Mock).mock.calls.at(-1)[0].zoom).toBeGreaterThan(11);
  });

  it("clusters close scans and filters them by EUDR verdict", async () => {
    const { getAllByTestId, getByTestId, queryAllByTestId } = render(<MapScreen />);
    await settle();
    expect(getAllByTestId("cluster")).toHaveLength(1); // ids 1 + 2 merge at country zoom
    fireEvent.press(getByTestId("verdict-conforme"));
    expect(queryAllByTestId("cluster")).toHaveLength(0);
    expect(getByTestId("verdict-conforme").props.accessibilityState.selected).toBe(true);
    expect(getByTestId("map-total")).toHaveTextContent("1");
    fireEvent.press(getByTestId("verdict-conforme"));
    expect(getAllByTestId("cluster")).toHaveLength(1);
  });

  it("opens a feature card on polygon tap and checks the point", async () => {
    const { getAllByTestId, getByTestId, getByText } = render(<MapScreen />);
    await settle();
    await act(async () => {
      getAllByTestId("polygon")[0].props.onPress();
    });
    expect(client.getMapFeature).toHaveBeenCalledWith("protected_areas", 5);
    expect(getByText("Parc national de la Lopé")).toBeTruthy();
    expect(getByText("Catégorie UICN")).toBeTruthy();
    await act(async () => {
      fireEvent.press(getByTestId("feature-check"));
    });
    expect(client.checkMapPoint).toHaveBeenCalledWith(-0.5, 11.5);
    expect(getByTestId("forest-checks")).toBeTruthy();
  });

  it("searches and flies to the result", async () => {
    const { getByTestId } = render(<MapScreen />);
    fireEvent.changeText(getByTestId("map-search"), "lop");
    await settle();
    expect(client.searchMap).toHaveBeenCalledWith("lop");
    await act(async () => {
      fireEvent.press(getByTestId("search-result-0"));
    });
    expect(mockAnimate).toHaveBeenCalled();
    expect(mockAnimate.mock.calls.at(-1)[0].longitudeDelta).toBeCloseTo(1.3);
  });

  it("switches base map and GFW layer from the legend", async () => {
    const { getByTestId, getAllByTestId } = render(<MapScreen />);
    await settle();
    fireEvent.press(getByTestId("legend-button"));
    fireEvent.press(getByTestId("base-hybrid"));
    expect(mockMapProps.current.mapType).toBe("hybrid");
    fireEvent.press(getByTestId("layer-tree_cover_loss"));
    expect(getAllByTestId("url-tile")[0].props.urlTemplate).toContain("{z}/{x}/{y}");
  });

  it("pins chantiers and open projects, opens their sheet and hides them from the legend", async () => {
    const onOpenProject = jest.fn();
    const { getByTestId, queryByTestId, getByText } = render(<MapScreen onOpenProject={onOpenProject} />);
    await settle();
    expect(getByTestId("project-pin-7")).toBeTruthy();
    expect(getByTestId("project-pin-8")).toBeTruthy();
    expect(queryByTestId("project-pin-9")).toBeNull();
    await act(async () => {
      getByTestId("project-pin-7").props.onPress();
    });
    expect(getByTestId("project-sheet")).toBeTruthy();
    expect(getByText("4/9 tiges du registre mesurées")).toBeTruthy();
    expect(getByText("Bois du Haut-Ogooué")).toBeTruthy();
    expect(getByText("CFAD-07")).toBeTruthy();
    fireEvent.press(getByTestId("project-open"));
    expect(onOpenProject).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
    fireEvent.press(getByTestId("legend-button"));
    fireEvent.press(getByTestId("layer-projects"));
    expect(queryByTestId("project-pin-8")).toBeNull();
  });

  it("long press runs a forest check; context panel shows national figures", async () => {
    const { getByTestId, getByText } = render(<MapScreen />);
    await settle();
    await act(async () => {
      mockMapProps.current.onLongPress({ nativeEvent: { coordinate: { latitude: 0, longitude: 10 } } });
    });
    expect(client.checkMapPoint).toHaveBeenCalledWith(0, 10);
    fireEvent.press(getByTestId("legend-button"));
    fireEvent.press(getByTestId("context-button"));
    await waitFor(() => expect(getByText("Forêt primaire humide 2001")).toBeTruthy());
    expect(getByText("22,7 M ha")).toBeTruthy();
  });

  it("opens a company on its team's scans and gives the Ministry no group switch", async () => {
    (client.listGroupTrees as jest.Mock).mockClear();
    const company = render(<MapScreen role="company" />);
    await settle();
    expect(client.listGroupTrees).toHaveBeenCalled();
    expect(company.getByText("Scans de l'équipe")).toBeTruthy();
    expect(company.getByText("Mes scans")).toBeTruthy();
    company.unmount();
    const admin = render(<MapScreen role="admin" />);
    await settle();
    expect(admin.queryByText("Groupe")).toBeNull();
    expect(admin.queryByText("Scans de l'équipe")).toBeNull();
  });

  it("places the trees of the register for the Ministry, by stage, and opens the tree", async () => {
    const { getByTestId, getAllByTestId, queryByTestId, queryAllByTestId } = render(<MapScreen role="admin" />);
    await settle();
    expect(client.listMyTrees).not.toHaveBeenCalled();
    expect(getAllByTestId("stem-cluster")).toHaveLength(1);
    fireEvent.press(getByTestId("stage-inventorie"));
    expect(queryAllByTestId("stem-cluster")).toHaveLength(0);
    expect(queryByTestId("verdict-conforme")).toBeNull();
    await act(async () => {
      getByTestId("stem-A1").props.onPress();
    });
    expect(getByTestId("tree-card")).toBeTruthy();
    expect(mockAnimate.mock.calls.at(-1)[0].latitude).toBeCloseTo(1.2);
    fireEvent.press(getByTestId("tree-open"));
    expect(getByTestId("tree-sheet")).toBeTruthy();
    expect(client.getTimberSheet).toHaveBeenCalledWith("A1");
  });

  it("shows the figure, the stages and one button for the layers on the desktop", async () => {
    mockDesktop = true;
    const { getByTestId, queryByTestId } = render(<MapScreen role="admin" />);
    await settle();
    expect(getByTestId("map-filters")).toHaveTextContent(/3.*arbres/);
    expect(getByTestId("trail-next")).toHaveTextContent("Choisissez une province");
    fireEvent.press(getByTestId("stage-abattu"));
    expect(queryByTestId("stem-A1")).toBeNull();
    fireEvent.press(getByTestId("stage-inventorie"));
    expect(getByTestId("stem-A1")).toBeTruthy(); // stages add up
    expect(queryByTestId("legend-sheet")).toBeNull();
    fireEvent.press(getByTestId("legend-button"));
    fireEvent.press(getByTestId("base-hybrid"));
    expect(mockMapProps.current.mapType).toBe("hybrid");
    act(() => mockMapProps.current.onPress());
    expect(queryByTestId("legend-sheet")).toBeNull();
  });

  it("filters by company, species and instruction, each filter a tag to take away", async () => {
    mockDesktop = true;
    const { getByTestId, queryByTestId } = render(<MapScreen role="admin" />);
    await settle();
    fireEvent.press(getByTestId("filter-button"));
    fireEvent.press(getByTestId("filter-tab-species"));
    fireEvent.press(getByTestId("species-Moabi"));
    expect(getByTestId("map-filters")).toHaveTextContent(/1.*sur 3 arbres/);
    expect(getByTestId("filters-see")).toHaveTextContent("Voir l'arbre");
    expect(getByTestId("stem-A2")).toBeTruthy();
    fireEvent.press(getByTestId("filters-see"));
    expect(queryByTestId("filter-sheet")).toBeNull();
    fireEvent.press(getByTestId("stage-inventorie"));
    expect(getByTestId("map-nothing")).toHaveTextContent(/Aucun arbre ne correspond/);
    fireEvent.press(getByTestId("filters-reset"));
    expect(queryByTestId("tag-species-Moabi")).toBeNull();
    expect(queryByTestId("map-nothing")).toBeNull();
    expect(getByTestId("map-total")).toHaveTextContent("3");
  });

  it("says in which province a chantier stands instead of asking for one", async () => {
    mockDesktop = true;
    const { getByTestId, queryByTestId } = render(<MapScreen role="admin" />);
    await settle();
    await act(async () => {
      getByTestId("project-pin-7").props.onPress();
    });
    expect(getByTestId("trail-province")).toBeTruthy();
    expect(queryByTestId("trail-next")).toBeNull();
  });

  it("finds a species or a company by typing, whatever the accents, and says where the stages come from", async () => {
    mockDesktop = true;
    const { getByTestId, queryByTestId } = render(<MapScreen role="admin" />);
    await settle();
    expect(getByTestId("filter-source")).toHaveTextContent("SNTBGÉtapes du bois");
    expect(queryByTestId("filter-source-note")).toBeNull();
    fireEvent.press(getByTestId("filter-source"));
    expect(getByTestId("filter-source-note")).toHaveTextContent(/destinées à être alimentées par le SNTBG/);
    fireEvent.press(getByTestId("filter-source-note"));
    fireEvent.press(getByTestId("filter-button"));
    fireEvent.changeText(getByTestId("map-search"), "azobe");
    expect(getByTestId("species-Azobé")).toBeTruthy();
    expect(queryByTestId("species-Moabi")).toBeNull();
    fireEvent(getByTestId("map-search"), "submitEditing");
    expect(getByTestId("map-total")).toHaveTextContent("1");
    expect(getByTestId("map-search").props.value).toBe("");
    fireEvent.press(getByTestId("species-Moabi")); // choices add up
    expect(getByTestId("map-total")).toHaveTextContent("2");
    expect(getByTestId("filter-button")).toHaveTextContent("Filtrer (2)");
    fireEvent.changeText(getByTestId("map-search"), "ogooue haut");
    expect(getByTestId("org-Bois du Haut-Ogooué")).toBeTruthy();
    fireEvent.changeText(getByTestId("map-search"), "zzz");
    expect(getByTestId("filter-none")).toHaveTextContent("Aucun résultat");
    expect(client.searchMap).not.toHaveBeenCalled();
  });

  it("filters straight from the one search of the map, without opening the filters", async () => {
    mockDesktop = true;
    const { getByTestId } = render(<MapScreen role="admin" />);
    await settle();
    fireEvent.changeText(getByTestId("map-search"), "moab");
    await settle();
    fireEvent.press(getByTestId("search-species-Moabi"));
    expect(getByTestId("tag-species-Moabi")).toBeTruthy();
    expect(getByTestId("map-total")).toHaveTextContent("1");
  });

  it("puts a chantier on the circle of its trees from afar, then beside them, each with its own press", async () => {
    mockDesktop = true;
    (client.listProjects as jest.Mock).mockResolvedValueOnce([
      { id: 7, title: "Chantier AAC 2026-1", kind: "chantier", status: "open", latitude: null, longitude: null, aac_id: 3, aac_label: "AAC 3", aac_lat: -2.9, aac_lon: 11, participant_count: 0, scan_count: 0 },
    ]);
    const { getByTestId, queryByTestId } = render(<MapScreen role="admin" />);
    await settle();
    expect(queryByTestId("project-pin-7")).toBeNull();
    expect(getByTestId("stem-cluster").props.holds).toBe(true);
    expect(getByTestId("stem-cluster").props.description).toBe("Un chantier ouvert");
    await act(async () => {
      getByTestId("stem-cluster").props.onPress();
    });
    expect(getByTestId("province-card")).toBeTruthy();
    expect(queryByTestId("project-sheet")).toBeNull();
    act(() => mockMapProps.current.onRegionChangeComplete({ latitude: -2.9, longitude: 11, latitudeDelta: 0.05, longitudeDelta: 0.05 }));
    await settle();
    expect(getByTestId("project-pin-7")).toBeTruthy();
    expect(getByTestId("stem-cluster").props.holds).toBe(false);
    await act(async () => {
      getByTestId("project-pin-7").props.onPress();
    });
    expect(getByTestId("trail-block")).toHaveTextContent("AAC 3");
    await act(async () => {
      fireEvent.press(getByTestId("project-block"));
    });
    expect(client.getMapFeature).toHaveBeenLastCalledWith("aac", 3);
    expect(getByTestId("feature-sheet")).toBeTruthy();
  });

  it("offers to go to the trees of a filter when none stands in the view", async () => {
    mockDesktop = true;
    const { getByTestId } = render(<MapScreen role="admin" />);
    await settle();
    act(() => mockMapProps.current.onRegionChangeComplete({ latitude: 1.2, longitude: 13.1, latitudeDelta: 0.1, longitudeDelta: 0.1 }));
    await settle();
    fireEvent.press(getByTestId("stage-abattu"));
    expect(getByTestId("map-nothing")).toHaveTextContent(/Aucun de ces arbres dans cette vue/);
    fireEvent.press(getByTestId("map-nothing-action"));
    expect(mockAnimate.mock.calls.at(-1)[0].latitude).toBeCloseTo(-2.9);
  });

  it("says that a layer holds nothing, and shows the loss since a chosen year", async () => {
    mockDesktop = true;
    const { getByTestId, getAllByTestId } = render(<MapScreen role="admin" />);
    await settle();
    fireEvent.press(getByTestId("legend-button"));
    expect(getByTestId("layer-logging_concessions")).toHaveTextContent(/Aucune donnée/);
    expect(getByTestId("layer-logging_concessions").props.accessibilityState.disabled).toBe(true);
    fireEvent.press(getByTestId("layer-tree_cover_loss"));
    fireEvent.press(getByTestId("loss-2021"));
    expect(getAllByTestId("url-tile")[0].props.urlTemplate).toContain("&start_year=2021");
  });

  it("goes from tree to tree and back to the country by the trail", async () => {
    mockDesktop = true;
    const { getByTestId, queryByTestId } = render(<MapScreen role="admin" />);
    await settle();
    await act(async () => {
      getByTestId("stem-A1").props.onPress();
    });
    expect(getByTestId("trail-tree")).toHaveTextContent("n° 12");
    expect(getByTestId("trail-province")).toHaveTextContent("Ogooué-Ivindo");
    fireEvent.press(getByTestId("tree-next"));
    expect(getByTestId("trail-tree")).toHaveTextContent("n° 13");
    expect(mockAnimate.mock.calls.at(-1)[0].longitudeDelta).toBeGreaterThan(4); // a tree never zooms
    fireEvent.press(getByTestId("map-back"));
    expect(queryByTestId("tree-card")).toBeNull();
    expect(queryByTestId("map-back")).toBeNull();
    fireEvent.press(getByTestId("trail-country"));
    expect(mockAnimate.mock.calls.at(-1)[0].latitudeDelta).toBeGreaterThan(4);
  });

  it("opens a group one level at a time: the province from afar, the trees standing together from close by", async () => {
    mockDesktop = true;
    const { getByTestId } = render(<MapScreen role="admin" />);
    await settle();
    await act(async () => {
      getByTestId("stem-cluster").props.onPress();
    });
    expect(getByTestId("province-card")).toHaveTextContent(/Nyanga|Ngounié/);
    expect(mockAnimate.mock.calls.at(-1)[0].longitudeDelta).toBeGreaterThan(1);
    act(() => mockMapProps.current.onRegionChangeComplete({ latitude: -2.9, longitude: 11, latitudeDelta: 0.02, longitudeDelta: 0.02 }));
    await settle();
    mockAnimate.mockClear();
    await act(async () => {
      getByTestId("stem-cluster").props.onPress();
    });
    expect(mockAnimate).not.toHaveBeenCalled();
    expect(getByTestId("group-card")).toHaveTextContent(/2 arbres/);
    fireEvent.press(getByTestId("place-tree-A3"));
    expect(getByTestId("tree-card")).toBeTruthy();
  });

  it("finds a tree by its number and never shows its internal code", async () => {
    mockDesktop = true;
    (client.searchMap as jest.Mock).mockResolvedValueOnce([
      { kind: "tree", layer: "tree", id: null, code: "A2", name: "n° 13", subtitle: "Moabi", lat: -2.9, lon: 11, west: null, south: null, east: null, north: null },
    ]);
    const { getByTestId, queryByText } = render(<MapScreen role="admin" />);
    await settle();
    fireEvent.changeText(getByTestId("map-search"), "9");
    await settle();
    expect(client.searchMap).toHaveBeenCalledWith("9");
    await act(async () => {
      fireEvent.press(getByTestId("search-result-0"));
    });
    expect(getByTestId("tree-card")).toHaveTextContent(/n° 13/);
    expect(queryByText("A2")).toBeNull();
  });

  it("drops a check answered after the card was closed, and says when a card cannot be read", async () => {
    let answer: (v: unknown) => void = () => undefined;
    (client.checkMapPoint as jest.Mock).mockReturnValueOnce(new Promise((r) => (answer = r)));
    const { getByTestId, getAllByTestId, queryByTestId, getByText } = render(<MapScreen />);
    await settle();
    await act(async () => {
      mockMapProps.current.onLongPress({ nativeEvent: { coordinate: { latitude: 0, longitude: 10 } } });
    });
    fireEvent.press(getByTestId("point-close"));
    await act(async () => answer({ verdict: "conforme", flags: [] }));
    expect(queryByTestId("point-sheet")).toBeNull();
    (client.getMapFeature as jest.Mock).mockRejectedValueOnce(new Error("503"));
    await act(async () => {
      getAllByTestId("polygon")[0].props.onPress();
    });
    expect(getByText("Fiche indisponible. Réessayez.")).toBeTruthy();
  });

  it("counts in a card the trees left by the filters", async () => {
    mockDesktop = true;
    const { getByTestId } = render(<MapScreen role="admin" />);
    await settle();
    await act(async () => {
      getByTestId("stem-cluster").props.onPress();
    });
    expect(getByTestId("province-card")).toHaveTextContent(/Abattus 2/);
    fireEvent.press(getByTestId("stage-inventorie"));
    expect(getByTestId("province-card")).toHaveTextContent(/Aucun arbre localisé/);
  });

  it("offers to try again when the register cannot be read", async () => {
    (client.getTimberPositions as jest.Mock).mockRejectedValueOnce(new Error("503"));
    const { getByText, queryByTestId } = render(<MapScreen role="admin" />);
    await settle();
    expect(queryByTestId("map-view")).toBeNull();
    await act(async () => {
      fireEvent.press(getByText("Réessayer"));
    });
    expect(queryByTestId("map-view")).toBeTruthy();
  });
});
