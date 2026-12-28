import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";

const mockModule = (code: string, label: string, figures = {}) => ({
  code,
  label,
  content: "contenu",
  rule: `Règle ${code}`,
  legal_ref: "Loi 016/01, art. 14",
  followed: 0,
  at_sntbg: 0,
  without_ref: 0,
  referenced: false,
  unlawful: 0,
  gaps: 0,
  last_at: null,
  sntbg_only: false,
  ...figures,
});
const mockState = {
  connected: false,
  legal_ref: "Arrêté n° 001",
  modules: [mockModule("transport", "Transport", { followed: 2, at_sntbg: 2, referenced: true }), mockModule("abattage", "Abattage", { followed: 5, at_sntbg: 2, without_ref: 3, unlawful: 1, referenced: true }), mockModule("stocks", "Gestion des stocks", { sntbg_only: true }), mockModule("inventaire", "Inventaire")],
};
jest.mock("../src/api/client", () => ({
  getSntbgFollowUp: jest.fn(async () => mockState),
  getTimberSheet: jest.fn(() => new Promise(() => {})),
  getSntbgRecords: jest.fn(async () => [
    { source: "foresterie", record_key: "GA-1", payload: { tree_code: "GA-1", painted_number: "12", species: "Lophira alata", aac: "AAC 1" }, status: "sans_reference", sntbg_ref: null, message: null },
  ]),
}));

import { getSntbgFollowUp, getSntbgRecords, getTimberSheet } from "../src/api/client";
import SntbgScreen from "../src/screens/ministry/SntbgScreen";

describe("SntbgScreen", () => {
  it("follows each module against its rule, and sends nothing", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-total")).toHaveTextContent("4"));
    expect(v.getByText("Données simulées")).toBeTruthy();
    expect(v.getByTestId("sntbg-module-abattage")).toHaveTextContent(/Règle abattage \(Loi 016\/01, art. 14\)1 coupe sans autorisation3 références manquantes/);
    expect(v.getByTestId("sntbg-module-transport")).toHaveTextContent(/Références fournies/);
    expect(v.getByTestId("sntbg-simulated")).toHaveTextContent(/pour tous les modules/);
    expect(v.getByTestId("sntbg-module-stocks")).toHaveTextContent(/Règle stocks \(Loi 016\/01, art. 14\)En attente du SNTBG/);
    expect(v.getByTestId("sntbg-module-inventaire")).toHaveTextContent(/Aucune donnée reçue/);
    expect(v.getAllByTestId(/^sntbg-module-/).map((n) => n.props.testID)[0]).toBe("sntbg-module-abattage");
    expect(v.queryByText(/Envoyer|Mettre à jour/)).toBeNull();
    fireEvent.press(v.getByTestId("sntbg-module-abattage"));
    await waitFor(() => expect(v.getByText("n° 12 · Lophira alata")).toBeTruthy());
    expect(v.queryByText("GA-1")).toBeNull();
    fireEvent.press(v.getByTestId("sntbg-record-GA-1"));
    expect(v.getByTestId("tree-sheet")).toBeTruthy();
    expect(getTimberSheet).toHaveBeenCalledWith("GA-1");
    fireEvent.press(v.getByTestId("tree-close"));
    expect(v.getByTestId("sntbg-sheet")).toBeTruthy();
  });

  it("explains the follow-up on demand", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-total")).toHaveTextContent("4"));
    expect(v.queryByTestId("sntbg-help-text")).toBeNull();
    fireEvent.press(v.getByTestId("sntbg-help"));
    expect(v.getByTestId("sntbg-help-text")).toHaveTextContent(/Suivre.*Vérifier.*Décider.*API du Ministère.*Cadre légal : Arrêté n° 001/);
  });

  it("keeps the modules concerned by a figure of the band", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-module-stocks")).toBeTruthy());
    fireEvent.press(v.getByTestId("sntbg-cell-sans"));
    expect(v.queryByTestId("sntbg-module-stocks")).toBeNull();
    expect(v.getByTestId("sntbg-module-abattage")).toBeTruthy();
  });

  it("tells what a module waiting for the SNTBG will be compared with", async () => {
    const colisage = mockModule("colisage", "Colisage", { sntbg_only: true, lots: { n: 2, volume_m3: 6.2 } });
    (getSntbgFollowUp as jest.Mock).mockResolvedValueOnce({ ...mockState, modules: [colisage] });
    (getSntbgRecords as jest.Mock).mockResolvedValueOnce([]);
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-module-colisage")).toHaveTextContent(/En attente du SNTBG2 lots produits \(6,2 m³\)/));
    fireEvent.press(v.getByTestId("sntbg-module-colisage"));
    expect(v.getByTestId("sntbg-checks")).toHaveTextContent(/Déjà connu2 lots produits.*Chaque colis provient d'un lot produit/);
    await waitFor(() => expect(v.getByText(/une fois l'échange de données convenu/)).toBeTruthy());
  });

  it("counts what a module of the SNTBG received", async () => {
    const stocks = mockModule("stocks", "Gestion des stocks", { sntbg_only: true, gaps: 2 });
    (getSntbgFollowUp as jest.Mock).mockResolvedValueOnce({ ...mockState, connected: true, modules: [stocks] });
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-module-stocks")).toHaveTextContent(/2 écarts à examiner/));
    expect(v.getByTestId("sntbg-cell-reference")).toHaveTextContent(/^0/);
  });

  it("drops the simulated tag once the SNTBG uses the API", async () => {
    (getSntbgFollowUp as jest.Mock).mockResolvedValueOnce({ ...mockState, connected: true });
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-total")).toHaveTextContent("4"));
    expect(v.queryByText("Données simulées")).toBeNull();
    expect(v.queryByText(/à convenir/)).toBeNull();
  });
});
