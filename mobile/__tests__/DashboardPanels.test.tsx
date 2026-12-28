import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

import { RatesPanel, RegistryPanel, SpeciesPanel } from "../src/screens/ministry/DashboardPanels";
import { HomeActivity, HomePath } from "../src/screens/ministry/HomeWood";
import MinistryHomeScreen from "../src/screens/ministry/MinistryHomeScreen";

const month = (key: string, felled: number, moved = 0, transformed = 0) => ({
  month: key, felled, felled_m3: felled * 8, moved, moved_m3: moved * 20, transformed, transformed_m3: transformed * 8,
  receipts: 0, receipts_fcfa: 0, scans: felled, co2e_kg: felled * 1000,
});
const mockMonths = [month("2025-12", 5, 1), month("2026-01", 2, 1, 1), month("2026-02", 1)];

const mockFull: any = {
  harvest: {
    registry_stems: 120,
    stems_standing: 80,
    stems_felled: 40,
    estimated_volume_m3: 900,
    by_species: [{ species: "Okoumé", stems: 30, volume_m3: 600 }],
    by_status: { abattu: 30, transforme: 10 },
    transformation_rate: 0.25,
  },
  titles: { total: 4, surface_ha: 120000, by_status: { actif: { status: "actif", count: 3 } } },
  aac: { total: 6, possibility_m3: 5000, by_status: { ouvert: { status: "ouvert", count: 2 } } },
  documents: { total: 10, expired: 2, expiring_soon: 1, by_status: { valide: { status: "valide", count: 8 } } },
  taxes: { dues_total: 10, overdue: 2, settled: 5, overdue_amount_fcfa: 3500000, dues_amount_fcfa: 20000000, settled_amount_fcfa: 10000000, receipts: 4, receipts_amount_fcfa: 38200000 },
  community: { agreements: 3, active: 2, contribution_fcfa: 1200000, annual_volume_m3: 800, avg_fdl_rate: 4.5 },
  transport: { documents: 7, volume_m3: 300 },
  certifications: { total: 2, by_status: {}, by_scheme: [{ scheme: "FSC", count: 2, surface_ha: 50000 }] },
  carbon: { scans: 12, co2e_kg: 5000, reference_scans: 1, linked_scans: 9, by_aac: [{ aac_id: 1, aac_label: "AAC 07", title_ref: null, scans: 3, co2e_kg: 2000 }] },
};

jest.mock("../src/api/client", () => ({
  getAdminInbox: jest.fn(async () => ({ total: 0, queues: [], alerts: [] })),
  dashboardOverview: jest.fn(async () => ({ ...mockFull, activity: mockMonths })),
  getMapLayers: jest.fn(async () => ({ labels: {}, layers: {} })),
  getProvinces: jest.fn(async () => []),
}));

describe("Accueil panels", () => {
  it("shows the rates, the registry and the species", () => {
    const view = render(
      <>
        <RatesPanel overview={mockFull} />
        <RegistryPanel overview={mockFull} />
        <SpeciesPanel overview={mockFull} />
      </>,
    );
    expect(view.getByTestId("status-titles")).toHaveTextContent(/3 sur 4Titres en vigueur/);
    expect(view.getByTestId("status-aac")).toHaveTextContent(/2 sur 6AAC ouvertes/);
    expect(view.getByText("Okoumé")).toBeTruthy();
    expect(view.getByTestId("gauge-panel-fiscal")).toHaveTextContent(/50 %/);
    expect(view.getByTestId("panel-compliance")).toHaveTextContent(/Valides75 %6.*Expirées25 %2/);
  });

  it("tolerates a partial overview", () => {
    const partial = { harvest: { estimated_volume_m3: 1 } } as any;
    const view = render(
      <>
        <RatesPanel overview={partial} />
        <RegistryPanel overview={partial} />
        <HomePath overview={partial} onOpen={jest.fn()} />
      </>,
    );
    expect(view.getByTestId("home-transformation")).toHaveTextContent(/^– %/);
  });

  it("follows the path of the wood, each step opening its trees", () => {
    const onOpen = jest.fn();
    const view = render(<HomePath overview={mockFull} onOpen={onOpen} />);
    expect(view.getByTestId("home-stage-inventorie")).toHaveTextContent(/80/);
    expect(view.getByTestId("home-transformation")).toHaveTextContent(/^25 %Taux de transformation10 sur 40/);
    fireEvent.press(view.getByTestId("home-stage-abattu"));
    expect(onOpen).toHaveBeenCalledWith("abattu");
  });

  it("gives the three figures of a month, then the twelve months again", () => {
    const view = render(<HomeActivity months={mockMonths} />);
    expect(view.getByTestId("activity-felled")).toHaveTextContent(/64 m³8 arbres/);
    fireEvent.press(view.getByTestId("activity-moved-2026-01"));
    expect(view.getByTestId("activity-period")).toHaveTextContent("janvier 2026");
    expect(view.getByTestId("activity-felled")).toHaveTextContent(/16 m³2 arbres/);
    expect(view.getByTestId("activity-moved")).toHaveTextContent(/20 m³1 bordereau$/);
    expect(view.getByTestId("activity-transformed")).toHaveTextContent(/8 m³1 arbre$/);
    fireEvent.press(view.getByTestId("activity-moved-2026-01"));
    expect(view.getByTestId("activity-felled")).toHaveTextContent(/64 m³8 arbres/);
  });

  it("counts the key figures over the chosen period", async () => {
    const view = render(<MinistryHomeScreen onOpenInbox={jest.fn()} onOpenOrgs={jest.fn()} onOpenDomain={jest.fn()} />);
    expect(await view.findByTestId("home-period-year")).toHaveProp("accessibilityState", { selected: true });
    expect(view.getByTestId("kpi-volume")).toHaveTextContent(/^24 m³.*3 arbres abattus$/);
    fireEvent.press(view.getByTestId("home-period-month"));
    expect(view.getByTestId("kpi-volume")).toHaveTextContent(/^8 m³/);
    expect(view.getByTestId("kpi-moved")).toHaveTextContent(/^0 m³/);
    fireEvent.press(view.getByTestId("home-period-all"));
    expect(view.getByTestId("kpi-volume")).toHaveTextContent(/^900 m³/);
  });
});
