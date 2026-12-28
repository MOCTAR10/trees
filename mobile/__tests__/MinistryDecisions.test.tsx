import { act, fireEvent, render } from "@testing-library/react-native";
import React from "react";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-camera", () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}));

jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3, High: 4 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: -0.5, longitude: 11.2 } })),
}));

jest.mock("../src/pdf", () => ({
  sharePdf: jest.fn(async () => undefined),
}));

jest.mock("../src/api/client", () => ({
  listProofFiles: jest.fn(async () => []),
  getInboxDetail: jest.fn(async () => ({
    id: 41,
    type: "pao",
    label: "PAO · AAC 41 · AAC 2026",
    org_name: "SFD",
    province_name: "Ogooué-Ivindo",
    authority: "Direction Provinciale",
    created_at: "2026-10-04T08:00:00Z",
    facts: [{ label: "Tiges", value: "12" }],
    checks: [
      { level: "ok", label: "Autorisation d'exploiter accordée" },
      { level: "ko", label: "2 tiges sous le DME" },
      { level: "warn", label: "Espèce CITES" },
    ],
    items: [{ label: "GA-DEMO-004", detail: "Okoumé · 52 cm", flags: ["below_dme"] }],
    approve_label: "Approuver",
    blocking: true,
  })),
  decideInbox: jest.fn(async () => ({ id: 41, status: "rejetee" })),
}));

import * as client from "../src/api/client";
import DecisionFlow from "../src/screens/ministry/DecisionFlow";
import DecisionScreen from "../src/screens/ministry/DecisionScreen";

const mocked = client as jest.Mocked<typeof client>;
const NOW = new Date("2026-10-14T10:00:00Z");
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

describe("Ministry decisions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the file, its checks and requires a reason to reject", async () => {
    const onDecided = jest.fn();
    const view = render(<DecisionScreen type="pao" id={41} onBack={jest.fn()} onDecided={onDecided} now={NOW} />);
    await flush();
    expect(mocked.getInboxDetail).toHaveBeenCalledWith("pao", 41);
    expect(view.getByText("PAO · AAC 41 · AAC 2026")).toBeTruthy();
    expect(view.getByText("Ogooué-Ivindo")).toBeTruthy();
    expect(view.getAllByTestId("check-ko")).toHaveLength(1);
    expect(view.getByText("GA-DEMO-004")).toBeTruthy();
    expect(view.getByTestId("decision-blocking")).toBeTruthy();

    fireEvent.press(view.getByTestId("decision-reject"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).not.toHaveBeenCalled();

    fireEvent.changeText(view.getByTestId("decision-motif"), "Tiges sous le DME");
    fireEvent.press(view.getByTestId("decision-reject"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).toHaveBeenCalledWith("pao", 41, false, "Tiges sous le DME", false);
    expect(onDecided).toHaveBeenCalled();
  });

  it("asks for a complement on documents, with a reason", async () => {
    mocked.getInboxDetail.mockResolvedValueOnce({
      id: 5,
      type: "documents",
      label: "Agrément d'exploitation",
      org_name: "SFD",
      province_name: "Ogooué-Ivindo",
      authority: "DGF",
      created_at: "2026-10-04T08:00:00Z",
      facts: [{ label: "Référence", value: "AGR-2026/03" }],
      checks: [{ level: "warn", label: "Pièce non valide" }],
      items: [],
      approve_label: "Valider",
      can_complement: true,
      blocking: false,
    } as never);
    const view = render(<DecisionScreen type="documents" id={5} onBack={jest.fn()} onDecided={jest.fn()} now={NOW} />);
    await flush();

    fireEvent.press(view.getByTestId("decision-complement"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).not.toHaveBeenCalled();

    fireEvent.changeText(view.getByTestId("decision-motif"), "Scan illisible");
    fireEvent.press(view.getByTestId("decision-complement"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).toHaveBeenCalledWith("documents", 5, false, "Scan illisible", true);
  });

  it("asks for the number and dates of the act before a favourable conclusion", async () => {
    mocked.getInboxDetail.mockResolvedValueOnce({
      id: 9,
      type: "titles",
      label: "CFAD · DEM-1",
      org_name: "SFD",
      province_name: null,
      authority: "DGF",
      created_at: "2026-10-04T08:00:00Z",
      facts: [],
      checks: [],
      items: [],
      approve_label: "Conforme",
      fields: [
        { key: "valid_from", label: "Début de l'exploration", type: "date" },
        { key: "valid_to", label: "Fin de l'exploration", type: "date" },
      ],
      blocking: false,
    } as never);
    const view = render(<DecisionScreen type="titles" id={9} onBack={jest.fn()} onDecided={jest.fn()} now={NOW} />);
    await flush();
    fireEvent.press(view.getByTestId("decision-approve"));
    fireEvent.changeText(view.getByTestId("decision-valid_from"), "01/02/2026");
    fireEvent.press(view.getByTestId("decision-approve"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).not.toHaveBeenCalled();
    expect(view.getByTestId("decision-error")).toHaveTextContent(/fin de l'exploration/);
    fireEvent.changeText(view.getByTestId("decision-valid_to"), "31/01/2027");
    fireEvent.press(view.getByTestId("decision-approve"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).toHaveBeenCalledWith("titles", 9, true, null, false, { valid_from: "2026-02-01", valid_to: "2027-01-31" });
  });

  it("approves with the domain label and surfaces server refusals", async () => {
    mocked.decideInbox.mockRejectedValueOnce(new Error("Autorisation manquante"));
    const onDecided = jest.fn();
    const view = render(<DecisionScreen type="pao" id={41} onBack={jest.fn()} onDecided={onDecided} now={NOW} />);
    await flush();
    expect(view.getByTestId("decision-approve")).toHaveTextContent("Approuver");
    fireEvent.press(view.getByTestId("decision-approve"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).toHaveBeenCalledWith("pao", 41, true, null, false);
    expect(view.getByTestId("decision-error")).toHaveTextContent("Autorisation manquante");
    expect(onDecided).not.toHaveBeenCalled();
  });

  it("records nothing on the first press: a result is chosen, then confirmed", async () => {
    const view = render(<DecisionScreen type="pao" id={41} onBack={jest.fn()} onDecided={jest.fn()} now={NOW} />);
    await flush();
    expect(view.getByTestId("decision-confirm")).toBeDisabled();
    fireEvent.press(view.getByTestId("decision-approve"));
    await flush();
    expect(mocked.decideInbox).not.toHaveBeenCalled();
    expect(view.getByTestId("decision-confirm")).toHaveTextContent("Enregistrer : Approuver");
  });

  it("goes from file to file, and back to the list after the last one", async () => {
    const row = (id: number) => ({ id, type: "pao" as const, label: `PAO ${id}`, org_name: "SFD", created_at: null, authority: "DGF", province_code: null, province_name: null });
    const base = await mocked.getInboxDetail("pao", 41);
    mocked.getInboxDetail.mockImplementation(async (_type, id) => ({ ...base, id, label: `PAO ${id}` }));
    const onDecided = jest.fn();
    const onBack = jest.fn();
    const view = render(<DecisionFlow start={{ type: "pao", id: 41 }} queue={[row(40), row(41), row(42)]} onBack={onBack} onDecided={onDecided} now={NOW} />);
    await flush();
    expect(view.getByTestId("decision-place")).toHaveTextContent("2 sur 3");
    fireEvent.press(view.getByTestId("decision-next"));
    await flush();
    expect(view.getByTestId("decision-next")).toBeDisabled();
    fireEvent.press(view.getByTestId("decision-prev"));
    await flush();

    fireEvent.press(view.getByTestId("decision-approve"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(onDecided).toHaveBeenLastCalledWith({ type: "pao", id: 41 });
    expect(view.getByText("PAO 42")).toBeTruthy();
    expect(view.getByTestId("decision-last")).toHaveTextContent(/Enregistré : Approuver.*PAO 41/);
    expect(view.getByTestId("decision-place")).toHaveTextContent("2 sur 2");
    expect(view.getByTestId("decision-confirm")).toBeDisabled();
    expect(onBack).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId("decision-approve"));
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId("decision-confirm"));
    await flush();
    expect(mocked.decideInbox).toHaveBeenCalledTimes(2);
  });

  it("points to the same tax waiting in the other queue", async () => {
    const base = await mocked.getInboxDetail("pao", 41);
    mocked.getInboxDetail.mockResolvedValueOnce({ ...base, related: [{ type: "taxes", id: 9, label: "Taxe de superficie 2026", reference: "Q-9" }] });
    const onOpenItem = jest.fn();
    const view = render(<DecisionScreen type="documents" id={5} onBack={jest.fn()} onDecided={jest.fn()} onOpenItem={onOpenItem} now={NOW} />);
    await flush();
    fireEvent.press(view.getByTestId("related-taxes-9"));
    expect(onOpenItem).toHaveBeenCalledWith("taxes", 9);
  });
});
