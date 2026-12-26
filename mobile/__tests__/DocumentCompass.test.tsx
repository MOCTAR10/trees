import { act, fireEvent, render } from "@testing-library/react-native";
import React from "react";

const link = (code: string, label: string) => ({ code, label, legal_ref: "Loi 016/01 art. 110", title_types: ["CFAD"], optional: false });
const doc = (code: string, label: string, scope: string, extra = {}) => ({
  code, label, scope_type: scope, authority: "DGF", competent_codes: ["DGF"], legal_ref: "Loi 016/01 art. 20",
  validity_months: null, requires: [], required_by: [], actors: ["integre"], ...extra,
});
const need = (code: string, kind = "requis", note: string | null = null) => ({ code, kind, note, in_checklist: false });
const stage = (key: string, title: string, documents: unknown[], acts: unknown[] = []) => ({ key, title, documents, acts });

jest.mock("../src/api/client", () => ({
  getDocumentCompass: jest.fn(),
  getAuthorityCompass: jest.fn(async () => ({ acting_authority: "Ministère", authorities: [] })),
}));

import * as client from "../src/api/client";
import DocumentCompassScreen from "../src/screens/DocumentCompassScreen";

const DATA = {
  own_profile: "integre",
  own_title_types: ["PFA"],
  actors: [
    { code: "negoce_export", label: "Négoce / Export", description: null, circuits: [{ title_type: null, stages: [stage("acheter", "Acheter le bois", [need("spec", "fournisseur")])] }] },
    {
      code: "integre", label: "Exploitant intégré", description: null,
      circuits: [
        { title_type: "CFAD", stages: [stage("concession", "Obtenir la concession", [need("plan"), need("convention")]), stage("vendre", "Vendre", [need("spec")])] },
        { title_type: "PFA", stages: [stage("titre", "Obtenir le permis", [], [{ text: "Réservé aux nationaux", legal_ref: "Loi 016/01 art. 96" }])] },
      ],
    },
  ],
  documents: [
    doc("plan", "Plan d'Aménagement", "title", { required_by: [link("convention", "Convention définitive")] }),
    doc("convention", "Convention définitive", "title", { requires: [link("plan", "Plan d'Aménagement")] }),
    doc("spec", "Spécification", "product", { authority: null }),
  ],
};

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => (client.getDocumentCompass as jest.Mock).mockResolvedValue(DATA));

describe("Document compass", () => {
  it("opens on the reader's profile and title, then follows the chosen title", async () => {
    const view = render(<DocumentCompassScreen />);
    await flush();
    expect(view.getByTestId("compass-actor-integre")).toHaveTextContent("Exploitant intégré (votre profil)");
    expect(view.getByTestId("compass-stage-titre")).toHaveTextContent(/Réservé aux nationaux.*Loi 016\/01 art\. 96/);
    expect(view.getByTestId("compass-title-PFA")).toHaveTextContent(/Votre titre.*Permis forestier associé/);
    expect(view.getByTestId("compass-title-CFAD")).not.toHaveTextContent(/Votre titre/);
    fireEvent.press(view.getByText("CFAD"));
    expect(view.getByTestId("compass-title-CFAD").props.accessibilityState).toEqual({ selected: true });
    expect(view.getByTestId("compass-stage-concession")).toHaveTextContent(/Plan d'Aménagement/);
    expect(view.queryByText("Par administration")).toBeNull();
  });

  it("shows the circuit of a document: basis, issuer, Ministry, next step", async () => {
    const view = render(<DocumentCompassScreen />);
    await flush();
    fireEvent.press(view.getByText("CFAD"));
    expect(view.queryByTestId("compass-circuit-convention")).toBeNull();
    fireEvent.press(view.getByTestId("compass-doc-convention"));
    expect(view.getByTestId("compass-circuit-convention")).toHaveTextContent(/S'appuie sur.*Plan d'Aménagement.*DGF.*Le Ministère/);
    fireEvent.press(view.getByTestId("compass-doc-plan"));
    expect(view.getByTestId("compass-circuit-plan")).toHaveTextContent(/Étape suivante, hors de l'application.*pour demander ou établir.*Convention définitive.*Administration compétente : DGF/);
  });

  it("says when the document comes from the supplier", async () => {
    const view = render(<DocumentCompassScreen />);
    await flush();
    fireEvent.press(view.getByTestId("compass-actor-negoce_export"));
    fireEvent.press(view.getByTestId("compass-doc-spec"));
    expect(view.getByTestId("compass-stage-acheter")).toHaveTextContent(/À demander au fournisseur/);
    expect(view.getByTestId("compass-circuit-spec")).toHaveTextContent(/Le fournisseur/);
  });

  it("opens the first step only, then any step or all of them", async () => {
    const view = render(<DocumentCompassScreen />);
    await flush();
    fireEvent.press(view.getByText("CFAD"));
    expect(view.getByTestId("compass-doc-plan")).toBeTruthy();
    expect(view.queryByTestId("compass-doc-spec")).toBeNull();
    fireEvent.press(view.getByTestId("compass-stage-toggle-vendre"));
    expect(view.getByTestId("compass-doc-spec")).toBeTruthy();
    fireEvent.press(view.getByText("Tout fermer"));
    expect(view.queryByTestId("compass-doc-plan")).toBeNull();
    fireEvent.press(view.getByText("Tout ouvrir"));
    expect(view.getByTestId("compass-doc-plan")).toBeTruthy();
  });

  it("explains only the labels used in the circuit on screen", async () => {
    const view = render(<DocumentCompassScreen />);
    await flush();
    expect(view.queryByTestId("compass-legend")).toBeNull();
    fireEvent.press(view.getByTestId("compass-actor-negoce_export"));
    expect(view.getByTestId("compass-legend")).toHaveTextContent(/1 À demander au fournisseur/);
    expect(view.getByTestId("compass-legend")).not.toHaveTextContent(/vous en remet une copie/);
    fireEvent.press(view.getByTestId("compass-legend-toggle"));
    expect(view.getByTestId("compass-legend")).toHaveTextContent(/votre fournisseur vous en remet une copie/);
    expect(view.getByTestId("compass-legend")).not.toHaveTextContent(/Obligatoire/);
  });

  it("searches documents without accents and lists the administrations for the Ministry", async () => {
    const view = render(<DocumentCompassScreen administrations />);
    await flush();
    fireEvent.press(view.getByText("Par document"));
    expect(view.queryByTestId("compass-doc-plan")).toBeNull();
    fireEvent.press(view.getByTestId("compass-scope-toggle-title"));
    expect(view.getByTestId("compass-doc-plan")).toBeTruthy();
    fireEvent.press(view.getByTestId("compass-scope-toggle-title"));
    fireEvent.changeText(view.getByTestId("compass-search"), "amenagement");
    expect(view.getByTestId("compass-doc-plan")).toBeTruthy();
    expect(view.queryByTestId("compass-doc-spec")).toBeNull();
    fireEvent.press(view.getByText("Par administration"));
    await flush();
    expect(view.getByTestId("authorities-screen")).toBeTruthy();
  });

  it("offers to retry after an error", async () => {
    (client.getDocumentCompass as jest.Mock).mockRejectedValueOnce(new Error("x"));
    const view = render(<DocumentCompassScreen />);
    await flush();
    fireEvent.press(view.getByText("Réessayer"));
    await flush();
    expect(view.getByTestId("compass-stage-titre")).toBeTruthy();
  });
});
