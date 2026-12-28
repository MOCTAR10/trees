import { act, fireEvent, render } from "@testing-library/react-native";
import React from "react";

import { SpeciesPanel } from "../src/screens/ministry/DashboardPanels";
import MinistryHomeScreen from "../src/screens/ministry/MinistryHomeScreen";

jest.mock("../src/web/DesktopFrame", () => ({
  ...jest.requireActual("../src/web/DesktopFrame"),
  useDesktop: () => true,
}));

const mockQueue = (key: string, count: number) => ({ key, label: key, authority: "DGF", count, oldest_at: count ? "2026-10-04T08:00:00Z" : null });

jest.mock("../src/api/client", () => ({
  getAdminInbox: jest.fn(async () => ({
    total: 27,
    queues: ["documents", "authorizations", "pao", "studies", "certifications", "taxes", "agreements", "titles"]
      .map((key) => mockQueue(key, key === "documents" ? 3 : 0))
      .concat([mockQueue("anomalies", 24), mockQueue("orphans", 0)]),
    alerts: [{ level: "risk", kind: "anomalies_hard", count: 8 }],
  })),
  dashboardOverview: jest.fn(async () => ({ harvest: { estimated_volume_m3: 147, registry_stems: 35, stems_felled: 12 } })),
  getMapLayers: jest.fn(async () => ({ labels: {}, layers: {} })),
  getProvinces: jest.fn(async () =>
    Array.from({ length: 9 }, (_, i) => ({ code: `GA-${i + 1}`, name: `Province ${i + 1}`, organisations: i === 0 ? 2 : 0, titles: 0, surface_ha: 0 })),
  ),
}));

it("keeps every queue and every point watched, and folds the provinces without title", async () => {
  const view = render(<MinistryHomeScreen onOpenInbox={jest.fn()} onOpenOrgs={jest.fn()} onOpenDomain={jest.fn()} />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(view.getAllByTestId(/^queue-/)).toHaveLength(8);
  expect(view.getAllByTestId(/^province-GA/)).toHaveLength(1);
  expect(view.getByTestId("provinces-quiet")).toHaveTextContent(/^8 provinces sans titre ni organisation/);
  fireEvent.press(view.getByTestId("provinces-quiet"));
  expect(view.getAllByTestId(/^province-GA/)).toHaveLength(9);
  expect(view.getAllByTestId(/^alert-/)).toHaveLength(6);
  expect(view.getByTestId("queue-titles")).toHaveTextContent(/À jour0$/);
  expect(view.getByTestId("alert-documents_expired")).toHaveTextContent("0Pièces expiréesRien à signaler");
  expect(view.getByTestId("alert-anomalies_hard")).toHaveTextContent("8Anomalies gravessur 24 ouvertes");
  expect(view.getByTestId("ministry-summary")).toHaveTextContent(/^3dossiers à traiter/);
});

it("scrolls the full list of species inside its card instead of stretching the page", () => {
  const by_species = Array.from({ length: 30 }, (_, i) => ({ species: `Essence ${i + 1}`, stems: 1, volume_m3: 30 - i }));
  const view = render(<SpeciesPanel overview={{ harvest: { by_species } } as any} />);
  expect(view.getAllByTestId(/^bars-species-item-/)).toHaveLength(6);
  expect(view.queryByTestId("bars-species-scroll")).toBeNull();
  fireEvent.press(view.getByTestId("bars-species-more"));
  expect(view.getAllByTestId(/^bars-species-item-/)).toHaveLength(30);
  expect(view.getByTestId("bars-species-scroll").props.style).toEqual({ height: 240 });
});
