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
  getSntbgRecords: jest.fn(async () => [
    { source: "foresterie", record_key: "GA-1", payload: { painted_number: "12", species: "Lophira alata", aac: "AAC 1" }, status: "sans_reference", sntbg_ref: null, message: null },
  ]),
}));

import { getSntbgFollowUp } from "../src/api/client";
import SntbgScreen from "../src/screens/ministry/SntbgScreen";

describe("SntbgScreen", () => {
  it("follows each module against its rule, and sends nothing", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-total")).toHaveTextContent("7"));
    expect(v.getByText("Données simulées")).toBeTruthy();
    expect(v.getByTestId("sntbg-module-abattage")).toHaveTextContent(/Règle abattage \(Loi 016\/01, art. 14\)1 coupe sans autorisation3 références manquantes/);
    expect(v.getByTestId("sntbg-module-transport")).toHaveTextContent(/Références fournies/);
    expect(v.getByTestId("sntbg-module-stocks")).toHaveTextContent(/Échange à convenir avec le SNTBG/);
    expect(v.getByTestId("sntbg-module-inventaire")).toHaveTextContent(/Aucune donnée reçue/);
    expect(v.getAllByTestId(/^sntbg-module-/).map((n) => n.props.testID)[0]).toBe("sntbg-module-abattage");
    expect(v.queryByText(/Envoyer|Mettre à jour/)).toBeNull();
    fireEvent.press(v.getByTestId("sntbg-module-abattage"));
    await waitFor(() => expect(v.getByText("n° 12 · Lophira alata")).toBeTruthy());
    expect(v.queryByText("GA-1")).toBeNull();
  });

  it("explains the follow-up on demand", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-total")).toHaveTextContent("7"));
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

  it("drops the simulated tag once the SNTBG uses the API", async () => {
    (getSntbgFollowUp as jest.Mock).mockResolvedValueOnce({ ...mockState, connected: true });
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-total")).toHaveTextContent("7"));
    expect(v.queryByText("Données simulées")).toBeNull();
    expect(v.queryByText(/à convenir/)).toBeNull();
  });
});
