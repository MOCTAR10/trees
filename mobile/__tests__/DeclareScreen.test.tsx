import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

jest.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: -0.71234, longitude: 13.61234 } })),
  Accuracy: { High: 4 },
}));

jest.mock("../src/api/client", () => ({
  listProofFiles: jest.fn(async () => [{ id: 1, file_name: "ame.pdf", mime_type: "application/pdf", size_bytes: 10, created_at: "2026-10-01", superseded_at: null }]),
  parseScannedCode: (raw: string) => ({ kind: "tree", code: raw.trim() }),
  listFellingAacOptions: jest.fn(async () => [
    { id: 29, label: "DEMO-AAC-2026-01", status: "ouvert", campaign_year: 2026, ufa_label: "UFA Démo 1", title_id: 3, title_type: "CFAD", title_reference: "DEMO-CFAD-01", blocker: null, authorization: { id: 50, authorization_type: "permis_annuel_operations", reference: "AME-2026-01", valid_to: "2027-10-01" } },
    { id: 30, label: "DEMO-AAC-2026-02", status: "ferme", campaign_year: 2026, ufa_label: "UFA Démo 1", title_id: 3, title_type: "CFAD", title_reference: "DEMO-CFAD-01", blocker: "no_authorization" },
    { id: 31, label: "FC-AAC-2026", status: "ouvert", campaign_year: 2026, ufa_label: "FC Oyem", title_id: 9, title_type: "FC", title_reference: "FC-OI-03", blocker: null },
  ]),
  listRegistryTrees: jest.fn(async () => [
    { id: 1, tree_code: "GA-INV-01", marking_type: "qr", species_scientific_name: "Aucoumea klaineana", measured_dbh_cm: 82, status: "inventorie", permit_number: null, aac_label: "DEMO-AAC-2026-01", aac_id: 29, latitude: -0.7, longitude: 13.6, created_at: "2026-10-01" },
    { id: 2, tree_code: "GA-INV-02", marking_type: "qr", species_scientific_name: null, measured_dbh_cm: null, status: "inventorie", permit_number: null, aac_label: "DEMO-AAC-2026-02", aac_id: 30, latitude: null, longitude: null, created_at: "2026-10-01" },
    { id: 3, tree_code: "GA-INV-03", marking_type: "qr", species_scientific_name: "Baillonella toxisperma", measured_dbh_cm: 120, status: "inventorie", permit_number: null, aac_label: "DEMO-AAC-2026-01", aac_id: 29, inventory_destination: "preserver", latitude: -0.7, longitude: 13.6, created_at: "2026-10-01" },
  ]),
  isFellable: (tree: { inventory_destination?: string | null }) =>
    !tree.inventory_destination || tree.inventory_destination === "abattre",
  createDeclaration: jest.fn(async () => ({
    id: 7,
    status: "soumise",
    lines_checked: [
      { tree_code: "GA-2026-0001", dme_cm: 70, violations: ["below_dme"] },
      { tree_code: "GA-2026-0002", dme_cm: 80, violations: [] },
    ],
  })),
}));

import { createDeclaration, listRegistryTrees } from "../src/api/client";
import DeclareScreen from "../src/screens/DeclareScreen";

describe("DeclareScreen", () => {
  it("validates, submits lines and shows per-line checks", async () => {
    const onDone = jest.fn();
    const { getByPlaceholderText, getAllByPlaceholderText, getAllByText, getByTestId, getByText } =
      render(<DeclareScreen onDone={onDone} onBack={jest.fn()} />);

    await waitFor(() => expect(getByTestId("aac-option-29")).toBeTruthy());
    fireEvent.press(getByTestId("submit-declaration"));
    expect(getByText("Choisissez l'AAC de la déclaration.")).toBeTruthy();

    expect(getByText("Aucune autorisation vérifiée (art. 14)")).toBeTruthy();
    fireEvent.press(getByTestId("aac-option-30"));
    fireEvent.press(getByTestId("submit-declaration"));
    expect(getAllByText("Aucune autorisation vérifiée (art. 14)").length).toBeGreaterThan(1);

    fireEvent.press(getByTestId("aac-option-29"));
    fireEvent.changeText(getByPlaceholderText(/GA-2026/), "GA-2026-0001");
    fireEvent.press(getByText(/Ajouter un pied/));

    const codeFields = getAllByPlaceholderText(/GA-2026/);
    expect(codeFields).toHaveLength(2);
    fireEvent.changeText(codeFields[1], "GA-2026-0002");

    fireEvent.press(getByTestId("submit-declaration"));
    expect(getByText(/Position GPS manquante/)).toBeTruthy();
    expect(createDeclaration).not.toHaveBeenCalled();

    fireEvent.press(getByTestId("locate-0"));
    fireEvent.press(getByTestId("locate-1"));
    await waitFor(() => expect(getAllByText(/Position : -0,71234, 13,61234/).length).toBe(2));

    fireEvent.press(getByTestId("submit-declaration"));

    await waitFor(() => expect(createDeclaration).toHaveBeenCalledTimes(1));
    const payload = (createDeclaration as jest.Mock).mock.calls[0][0];
    expect(payload.permit_type).toBeUndefined();
    expect(payload.permit_number).toBeUndefined();
    expect(payload).toMatchObject({ aac_id: 29, title_id: 3, aac_label: "DEMO-AAC-2026-01" });
    expect(payload.lines.map((l: { tree_code: string }) => l.tree_code)).toEqual([
      "GA-2026-0001",
      "GA-2026-0002",
    ]);

    await waitFor(() => expect(getByText(/Déclaration n°7/)).toBeTruthy());
    expect(getByText("Sous DME")).toBeTruthy();
    // Clean-line badge + dismiss button share the "OK" label.
    expect(getAllByText("OK").length).toBeGreaterThanOrEqual(2);

    fireEvent.press(getAllByText("OK").slice(-1)[0]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("takes the inventoried stems of the chosen AAC", async () => {
    const { getByTestId, getByText, queryByTestId } = render(
      <DeclareScreen onDone={jest.fn()} onBack={jest.fn()} />,
    );
    await waitFor(() => expect(getByTestId("aac-option-29")).toBeTruthy());
    fireEvent.press(getByTestId("aac-option-29"));
    expect(getByText("Reprendre l'inventaire (1 tige)")).toBeTruthy();
    fireEvent.press(getByTestId("declare-from-inventory"));
    expect(queryByTestId("declare-from-inventory")).toBeNull();
    expect(getByTestId("tree-code-0").props.value).toBe("GA-INV-01");
    (createDeclaration as jest.Mock).mockClear();
    fireEvent.press(getByTestId("submit-declaration"));
    await waitFor(() => expect(createDeclaration).toHaveBeenCalledTimes(1));
    const line = (createDeclaration as jest.Mock).mock.calls[0][0].lines[0];
    expect(line).toMatchObject({ tree_code: "GA-INV-01", marking_type: "qr", measured_dbh_cm: 82 });
  });

  it("shows the title of the chosen AAC and adapts each stem to its marking", async () => {
    const { getByTestId, getByText, queryByTestId, getByPlaceholderText } = render(
      <DeclareScreen onDone={jest.fn()} onBack={jest.fn()} />,
    );
    await waitFor(() => expect(getByTestId("aac-option-31")).toBeTruthy());
    expect(queryByTestId("declare-title")).toBeNull();
    fireEvent.press(getByTestId("aac-option-31"));
    expect(getByText("Forêt communautaire")).toBeTruthy();
    expect(getByText("FC-OI-03")).toBeTruthy();
    expect(getByTestId("declare-title-note").props.children).toMatch(/communauté/);
    fireEvent.press(getByTestId("aac-option-29"));
    expect(getByText(/CFAD — Concession/)).toBeTruthy();

    expect(getByText("Code de la plaque QR")).toBeTruthy();
    fireEvent.press(getByText("N° peint"));
    expect(getByText("Numéro peint")).toBeTruthy();
    expect(getByPlaceholderText(/N° peint, ex/)).toBeTruthy();
    fireEvent.press(getByText("GPS + photo"));
    expect(getByText("Position attendue pour ce marquage.")).toBeTruthy();

    fireEvent.press(getByTestId("locate-0"));
    await waitFor(() => expect(getByText("Position : -0,71234, 13,61234")).toBeTruthy());
  });

  it("shows the authorization already filed for the AAC", async () => {
    const view = render(<DeclareScreen onDone={jest.fn()} onBack={jest.fn()} />);
    await waitFor(() => expect(view.getByTestId("aac-option-29")).toBeTruthy());
    fireEvent.press(view.getByTestId("aac-option-29"));
    expect(view.getByText("Autorisation de mise en exploitation (AME)")).toBeTruthy();
    expect(view.getByText("AME-2026-01")).toBeTruthy();
    await waitFor(() => expect(view.getByText("ame.pdf")).toBeTruthy());
    expect(view.queryByTestId("proof-attach-authorization-50")).toBeNull();
    fireEvent.press(view.getByTestId("aac-option-30"));
    expect(view.getByTestId("declare-authorization-missing")).toBeTruthy();
  });

  it("picks up again the trees of a refused declaration", async () => {
    const tree = { id: 4, tree_code: "GA-REF-01", marking_type: "qr" as const, species_scientific_name: "Aucoumea klaineana", measured_dbh_cm: 90, status: "declare" as const, permit_number: null, aac_label: null, aac_id: 29, latitude: -0.7, longitude: 13.6, created_at: "2026-10-01" };
    (listRegistryTrees as jest.Mock).mockImplementation(async (status: string) =>
      status === "declare" ? [{ ...tree, refused: true }, { ...tree, id: 5, tree_code: "GA-WAIT-01", refused: false }] : [],
    );
    const view = render(<DeclareScreen onDone={jest.fn()} onBack={jest.fn()} />);
    await waitFor(() => expect(view.getByTestId("aac-option-29")).toBeTruthy());
    fireEvent.press(view.getByTestId("aac-option-29"));
    expect(view.getByText("Reprendre les pieds refusés (1)")).toBeTruthy();
    fireEvent.press(view.getByTestId("declare-from-refused"));
    expect(view.getByDisplayValue("GA-REF-01")).toBeTruthy();
    expect(view.queryByTestId("declare-from-refused")).toBeNull();
  });
});
