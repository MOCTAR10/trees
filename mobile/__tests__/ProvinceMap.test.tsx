import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import { AdminInbox, DashboardOverview, MapLayers, ProvinceSummary } from "../src/api/client";
import { provinceColor, PROVINCE_SHAPES, sharesOf } from "../src/components/gabon/geometry";
import { plotAt, plotsFrom } from "../src/components/gabon/plots";
import DashboardPanels from "../src/screens/ministry/DashboardPanels";
import ProvinceMap from "../src/screens/ministry/ProvinceMap";
import { badgesFrom } from "../src/web/useInboxBadges";

const PROVINCES: ProvinceSummary[] = [
  { code: "GA-6", name: "Ogooué-Ivindo", organisations: 2, titles: 2, surface_ha: 64800, aac: 3, aac_open: 2 },
  { code: "GA-2", name: "Haut-Ogooué", organisations: 1, titles: 1, surface_ha: 118500, aac: 3, aac_open: 1 },
  { code: "GA-1", name: "Estuaire", organisations: 0, titles: 0, surface_ha: 0, aac: 0, aac_open: 0 },
];

const feature = (properties: Record<string, unknown>, x: number, y: number, side: number) => ({
  type: "Feature" as const,
  geometry: { type: "Polygon", coordinates: [[[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]]] },
  properties,
});
const mockLayers: MapLayers = {
  labels: {},
  layers: {
    ufa: { type: "FeatureCollection", features: [feature({ id: 4, name: "UFA Okondja", holder: "Bois du Haut-Ogooué", title_ref: "CFAD-01" }, 13.4, -1, 0.4)] },
    aac: {
      type: "FeatureCollection",
      features: [
        feature({ id: 9, name: "AAC 2026-2", subtitle: "soumis", campaign_year: 2026, ufa_id: 4, ufa: "UFA Okondja" }, 13.6, -0.8, 0.02),
        feature({ id: 8, name: "AAC 2026-1", subtitle: "ouvert", campaign_year: 2026, ufa_id: 4, ufa: "UFA Okondja" }, 13.5, -0.8, 0.02),
        feature({ id: 7, name: "AAC FC", subtitle: "ouvert", ufa_id: 5, ufa: "Série Massaha" }, 12.7, 0.4, 0.02),
      ],
    },
    logging_concessions: { type: "FeatureCollection", features: [feature({ id: 1, name: "Concession A" }, 13, -2, 2)] },
    protected_areas: {
      type: "FeatureCollection",
      features: [
        feature({ id: 2, name: "Parc national de la Lopé", subtitle: "Parc national" }, 11.4, -0.8, 0.5),
        feature({ id: 3, name: "Bas Ogooué", subtitle: "Wetland" }, 10, -1, 0.5),
      ],
    },
  },
};
jest.mock("../src/api/client", () => ({ getMapLayers: jest.fn(async () => mockLayers) }));

describe("Plots of the map", () => {
  it("groups the cut blocks under their unit and keeps the national parks only", () => {
    const { plots, sites } = plotsFrom(mockLayers);
    expect(sites.map((s) => [s.name, s.blocks.map((b) => `${b.name} ${b.status}`)])).toEqual([
      ["UFA Okondja", ["AAC 2026-1 ouvert", "AAC 2026-2 soumis"]],
      ["Série Massaha", ["AAC FC ouvert"]],
    ]);
    expect(plots.filter((p) => p.kind === "parks").map((p) => p.name)).toEqual(["Parc national de la Lopé"]);
    expect(plotsFrom(null)).toEqual({ plots: [], sites: [] });
  });

  it("finds the topmost plot shown under the mouse", () => {
    const { plots } = plotsFrom(mockLayers);
    const at: [number, number] = [13.5 - 11.6, -0.9 + 0.82];
    expect(plotAt(plots, { units: true, concessions: true, parks: true }, at)?.name).toBe("UFA Okondja");
    expect(plotAt(plots, { units: false, concessions: true, parks: true }, at)?.name).toBe("Concession A");
    expect(plotAt(plots, { units: false, concessions: false, parks: true }, at)).toBeNull();
  });

  it("has a single filter: the outlines, concessions off at first", async () => {
    const view = render(<ProvinceMap provinces={PROVINCES} height={280} />);
    await waitFor(() => view.getByTestId("map-layer-units"));
    expect(view.queryAllByRole("tab")).toHaveLength(0);
    const checked = () => view.getAllByRole("checkbox").map((box) => box.props.accessibilityState.checked);
    expect(checked()).toEqual([true, false, true]);
    fireEvent.press(view.getByTestId("map-layer-concessions"));
    expect(checked()).toEqual([true, true, true]);
  });
});

describe("Province map", () => {
  it("shows the area under title", async () => {
    const view = render(<ProvinceMap provinces={PROVINCES} height={280} />);
    await waitFor(() => view.getByTestId("map-layer-units"));
    expect(view.getByTestId("map-total")).toHaveTextContent("Superficie sous titre : 183 k ha");
  });

  it("knows the nine provinces and keeps the lightest tint for the largest figure", () => {
    expect(PROVINCE_SHAPES.map((s) => s.code).sort()).toEqual(Array.from({ length: 9 }, (_, i) => `GA-${i + 1}`));
    expect(sharesOf({ a: 5, b: 10, c: 0 })).toEqual({ a: 0.5, b: 1, c: 0 });
    expect(sharesOf({ a: 0 })).toEqual({ a: 0 });
    expect(provinceColor(0)).not.toBe(provinceColor(0.01));
  });
});

describe("National rates", () => {
  it("counts missing and expired pieces as not in force", () => {
    const overview = {
      harvest: { stems_felled: 20, by_status: { transforme: 6, abattu: 14 } },
      taxes: { settled: 2, dues_total: 6, overdue: 3, settled_amount_fcfa: 47_550_000, dues_amount_fcfa: 75_250_000, overdue_amount_fcfa: 26_900_000 },
      documents: { total: 31, expired: 2, without_file: 11, by_status: { valide: { status: "valide", count: 13 }, manquant: { status: "manquant", count: 15 }, soumis: { status: "soumis", count: 3 } } },
    } as unknown as DashboardOverview;
    const view = render(<DashboardPanels overview={overview} />);
    expect(view.getByTestId("gauge-panel-compliance")).toHaveTextContent(/35 %.*sur 31 pièces suivies/);
    expect(view.getByTestId("gauge-panel-exploitation")).toHaveTextContent(/30 %/);
    expect(view.getByTestId("panel-compliance")).toHaveTextContent(/Dont 11 valides sans document joint/);
    expect(view.getByTestId("gauge-panel-fiscal")).toHaveTextContent(/63 %.*FCFA dus/);
    expect(view.getByTestId("panel-fiscal")).toHaveTextContent(/art\. 244 et 283.*En retard3 échéances26,9 M FCFA/);
  });
});

it("keeps two counters in the side menu: files to decide and open anomalies", () => {
  const inbox = {
    total: 27,
    alerts: [],
    queues: [
      { key: "studies", label: "", authority: "", count: 2, oldest_at: null },
      { key: "anomalies", label: "", authority: "", count: 24, oldest_at: null },
      { key: "pao", label: "", authority: "", count: 1, oldest_at: null },
      { key: "titles", label: "", authority: "", count: 0, oldest_at: null },
    ],
  } as AdminInbox;
  expect(badgesFrom(inbox)).toEqual({ inbox: 3, anomalies: 24 });
});
