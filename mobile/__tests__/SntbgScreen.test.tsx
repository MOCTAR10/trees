import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";

const mockModule = (code: string, label: string, out = {}, sends = true) => ({
  code,
  label,
  content: "contenu",
  sends,
  last_at: null,
  outgoing: { pret: 0, connu: 0, envoye: 0, simule: 0, refuse: 0, ...out },
  incoming: { recu: 0, rapproche: 0, ecart: 0, inconnu: 0 },
});
const mockState = {
  connected: false,
  inbound_ready: false,
  layout: "x",
  legal_ref: "Arrêté n° 001",
  modules: [mockModule("abattage", "Abattage", { pret: 3, connu: 2 }), mockModule("stocks", "Gestion des stocks", {}, false)],
};
jest.mock("../src/api/client", () => ({
  getSntbgGateway: jest.fn(async () => mockState),
  prepareSntbg: jest.fn(async () => mockState),
  sendSntbg: jest.fn(async () => ({ simulated: true, sent: 3, refused: 0, remaining: 0, stopped: null })),
  getSntbgRecords: jest.fn(async () => [
    { id: 1, direction: "sortant", record_key: "GA-1", payload: { painted_number: "12", species: "Lophira alata", aac: "AAC 1" }, status: "envoye", simulated: true, sntbg_ref: null, message: null, updated_at: "2026-12-26" },
  ]),
}));

import { getSntbgGateway, sendSntbg } from "../src/api/client";
import SntbgScreen from "../src/screens/ministry/SntbgScreen";

describe("SntbgScreen", () => {
  it("without access, only simulates and says so", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByText("Non connectée")).toBeTruthy());
    expect(v.getByTestId("sntbg-total")).toHaveTextContent("5");
    expect(v.getByTestId("sntbg-module-abattage")).toHaveTextContent(/Prêts : 3 · Déjà au SNTBG : 2/);
    expect(v.getByTestId("sntbg-module-stocks")).toHaveTextContent(/Données reçues du SNTBG seulement/);
    fireEvent.press(v.getByTestId("sntbg-send"));
    await waitFor(() => expect(v.getByTestId("sntbg-info")).toHaveTextContent(/Simulation : 3 enregistrements.*rien n'a été envoyé/));
    expect(sendSntbg).toHaveBeenCalledWith(true);
    fireEvent.press(v.getByTestId("sntbg-module-abattage"));
    await waitFor(() => expect(v.getByText("n° 12 · Lophira alata")).toBeTruthy());
    expect(v.queryByText("GA-1")).toBeNull();
    expect(v.getByText("Simulé")).toBeTruthy();
  });

  it("explains the exchange and its figures on demand", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-total")).toHaveTextContent("5"));
    expect(v.getByText("Registre officiel du bois")).toBeTruthy();
    expect(v.queryByTestId("sntbg-help-text")).toBeNull();
    fireEvent.press(v.getByTestId("sntbg-help"));
    expect(v.getByTestId("sntbg-help-text")).toHaveTextContent(/Le SNTBG ne reçoit rien.*Déjà au SNTBG : avec leur référence.*ne crée ni numéro, ni référence, ni QR/);
  });

  it("keeps the modules concerned by a figure of the band", async () => {
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByTestId("sntbg-module-stocks")).toBeTruthy());
    fireEvent.press(v.getByTestId("sntbg-cell-connu"));
    expect(v.queryByTestId("sntbg-module-stocks")).toBeNull();
    expect(v.getByTestId("sntbg-module-abattage")).toBeTruthy();
  });

  it("sends for real once connected", async () => {
    (getSntbgGateway as jest.Mock).mockResolvedValueOnce({ ...mockState, connected: true });
    const v = render(<SntbgScreen />);
    await waitFor(() => expect(v.getByText("Connectée")).toBeTruthy());
    fireEvent.press(v.getByText("Envoyer au SNTBG"));
    await waitFor(() => expect(sendSntbg).toHaveBeenLastCalledWith(false));
  });
});
