import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

import { AdminInbox, DashboardOverview, ProvinceSummary } from "../src/api/client";
import { provinceColor, PROVINCE_SHAPES, sharesOf } from "../src/components/gabon/geometry";
import DashboardPanels from "../src/screens/ministry/DashboardPanels";
import ProvinceMap from "../src/screens/ministry/ProvinceMap";
import { badgesFrom } from "../src/web/useInboxBadges";

const PROVINCES: ProvinceSummary[] = [
  { code: "GA-6", name: "Ogooué-Ivindo", organisations: 2, titles: 2, surface_ha: 64800, aac: 3, aac_open: 2 },
  { code: "GA-2", name: "Haut-Ogooué", organisations: 1, titles: 1, surface_ha: 118500, aac: 3, aac_open: 1 },
  { code: "GA-1", name: "Estuaire", organisations: 0, titles: 0, surface_ha: 0, aac: 0, aac_open: 0 },
];

describe("Province map", () => {
  it("switches between area, AAC and organisations", () => {
    const view = render(<ProvinceMap provinces={PROVINCES} height={280} />);
    expect(view.getByTestId("map-total")).toHaveTextContent("Superficie sous titre : 183 k ha");
    fireEvent.press(view.getByTestId("map-metric-aac"));
    expect(view.getByTestId("map-metric-aac").props.accessibilityState).toEqual({ selected: true });
    expect(view.getByTestId("map-total")).toHaveTextContent("Assiettes annuelles de coupe : 6");
    expect(view.queryByTestId("map-metric-possibility")).toBeNull();
    fireEvent.press(view.getByTestId("map-metric-organisations"));
    expect(view.getByTestId("map-total")).toHaveTextContent("Organisations titulaires par province");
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
