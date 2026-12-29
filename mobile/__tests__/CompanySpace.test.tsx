import { act, fireEvent, render } from "@testing-library/react-native";
import React from "react";

jest.mock("../src/pdf", () => ({
  sharePdf: jest.fn(async () => undefined),
}));

jest.mock("../src/api/client", () => ({
  listProofFiles: jest.fn(async () => []),
  fileStatement: jest.fn(async (year: number, quarter?: number) => ({
    id: 1, period_year: year, quarter, stems_felled: 12, volume_m3: 96.5, reference: null,
    filed_at: "2026-10-14T10:00:00Z", due: `${year + 1}-03-31`, late: true,
  })),
  getStatement: jest.fn(async () => ({
    totals: { stems_felled: 12, estimated_volume_m3: 96.5 },
    by_species: [{ species: "Aucoumea klaineana", stems: 12, volume_m3: 96.5 }],
    transport: { documents: 2, volume_m3: 40 },
  })),
  getCompanySpace: jest.fn(async () => ({
    summary: { blocks_open: 1, blocks: 3, to_fell: 4, to_ship: 0, to_process: 0, in_stock: 2, pieces_ok: 5, pieces: 6, dues: { count: 1, amount_fcfa: 4200000, next_due: "2020-02-11" } },
    areas: { felling: true, mill: false },
    waiting: [{ kind: "pao", id: 5, label: "AAC 5", sent_at: "2026-12-24T10:00:00Z" }],
    organization: { id: 10, name: "Société Forestière Démo", org_type: "entreprise", profile_code: "integre" },
    todo: [
      { kind: "document", level: "risk", label: "Agrément professionnel : à fournir", target: "documents", motif: "Page 2 absente" },
      { kind: "to_fell", level: "info", label: "1 arbre(s) vérifié(s) à abattre", target: "grumes", count: 1 },
      { kind: "statement", level: "risk", label: "État annuel 2025 à transmettre", target: "tracabilite", year: 2025 },
      { kind: "quarter", level: "warn", label: "État du 3e trimestre 2026 à transmettre", target: "tracabilite", year: 2026, quarter: 3 },
    ],
    decisions: [
      {
        kind: "pao",
        id: 41,
        label: "PAO · AAC 41 · CFAD-01",
        status: "rejetee",
        outcome: "rejet",
        motif: "Tiges sous le DME",
        decided_at: "2026-10-10T08:00:00Z",
        acting_authority: "Ministère des Eaux et Forêts",
        competent_codes: ["DP"],
        competent_names: ["Directions Provinciales des Eaux et Forêts"],
        competence_note: "…",
      },
      {
        kind: "studies",
        id: 3,
        label: "EIE · CFAD-01",
        status: "valide",
        outcome: "accord",
        motif: null,
        decided_at: null,
        acting_authority: "Ministère des Eaux et Forêts",
        competent_codes: ["DGFAP", "DGE"],
        competent_names: [],
        competence_note: "…",
      },
      {
        kind: "documents",
        id: 22,
        label: "Agrément professionnel",
        status: "complement",
        outcome: "complement",
        motif: "Page 2 absente",
        decided_at: "2026-12-21T08:00:00Z",
        acting_authority: "Ministère des Eaux et Forêts",
        competent_codes: [],
        competent_names: [],
        competence_note: "…",
      },
    ],
    anomalies: [
      { type: "below_dme", severity: "hard", label: "Arbre abattu sous le diamètre minimum (DME)", subject: "GA-DEMO-001", detail: "55 cm < 70 cm", aac_label: null, detected_at: null },
    ],
  })),
  getAuthorityCompass: jest.fn(async () => ({
    acting_authority: "Ministère des Eaux et Forêts",
    authorities: [
      { code: "DGF", name: "Direction Générale des Forêts", mission: "Titres", actions: ["Instruire les titres"], pending: 2, documents: [{ code: "x", label: "Permis CITES", legal_ref: "CITES annexe II", validity_months: null }], acting_authority: "Ministère des Eaux et Forêts" },
      { code: "ANPN", name: "Agence Nationale des Parcs Nationaux", mission: "Parcs", actions: ["Avis"], pending: 0, documents: [{ code: "x", label: "Permis CITES", legal_ref: "CITES annexe II", validity_months: null }], acting_authority: "Ministère des Eaux et Forêts" },
    ],
  })),
}));

import * as client from "../src/api/client";
import CompanyNav, { groupOf } from "../src/components/CompanyNav";
import CompanyHomeScreen from "../src/screens/CompanyHomeScreen";
import AuthoritiesScreen from "../src/screens/ministry/AuthoritiesScreen";

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

describe("Company space and authority compass", () => {
  it("lists actions due, decisions with their reason, and anomalies", async () => {
    const onOpen = jest.fn();
    const view = render(<CompanyHomeScreen onOpen={onOpen} />);
    await flush();
    expect(view.getByText("Société Forestière Démo")).toBeTruthy();
    expect(view.getByTestId("figure-blocks")).toHaveTextContent(/1 \/ 3/);
    expect(view.getByTestId("figure-dues")).toHaveTextContent(/en retard depuis le 11\/02\/2020/);
    expect(view.getByTestId("waiting-pao-5")).toHaveTextContent(/PAO · AAC 5/);
    expect(view.getByTestId("company-todo")).toHaveTextContent(/Motif : Page 2 absente/);
    fireEvent.press(view.getByTestId("todo-to_fell-1"));
    expect(onOpen).toHaveBeenCalledWith("grumes");
    expect(view.getByTestId("decision-pao-41")).toHaveTextContent(/Motif : Tiges sous le DME/);
    expect(view.getByTestId("decision-pao-41")).toHaveTextContent(/Vérification de conformité · DP/);
    expect(view.getByTestId("decision-pao-41")).toHaveTextContent(/Non conforme/);
    expect(view.getByTestId("decision-studies-3")).toHaveTextContent(/Conforme/);
    expect(view.getByTestId("decision-documents-22")).toHaveTextContent(/À compléter/);
    expect(view.getByTestId("decision-documents-22")).toHaveTextContent(/Motif : Page 2 absente/);
    expect(view.getByTestId("company-anomalies")).toHaveTextContent(/GA-DEMO-001/);
  });

  it("transmits the annual statement from the to-do list", async () => {
    const view = render(<CompanyHomeScreen onOpen={jest.fn()} />);
    await flush();
    fireEvent.press(view.getByTestId("file-statement-2025"));
    await flush();
    expect(client.fileStatement).not.toHaveBeenCalled();
    expect(view.getByTestId("statement-felled")).toHaveTextContent(/12/);
    fireEvent.press(view.getByTestId("statement-submit"));
    await flush();
    expect(client.fileStatement).toHaveBeenCalledWith(2025, undefined);
    expect(view.getByTestId("company-notice")).toHaveTextContent("État transmis au Ministère, hors délai.");
  });

  it("transmits a quarterly statement (art. 136)", async () => {
    const view = render(<CompanyHomeScreen onOpen={jest.fn()} />);
    await flush();
    fireEvent.press(view.getByTestId("file-statement-2026-3"));
    await flush();
    fireEvent.press(view.getByTestId("statement-submit"));
    await flush();
    expect(client.fileStatement).toHaveBeenCalledWith(2026, 3);
  });

  it("groups the company screens into work areas", () => {
    expect(groupOf("grumes")).toBe("exploitation");
    expect(groupOf("cert")).toBe("finances");
    const onChange = jest.fn();
    const labels = {
      accueil: "Accueil", abattage: "Abattage", grumes: "Grumes", tracabilite: "Traçabilité", documents: "Pièces",
      titres: "Titres", cert: "Certifications", boussole: "Boussole", taxes: "Taxes", ccc: "Communautés", eudr: "EUDR", residues: "Résidus",
      equipe: "Équipe", usine: "Usine",
    };
    const view = render(<CompanyNav tab="grumes" labels={labels} onChange={onChange} />);
    expect(view.getByTestId("company-tab-tracabilite")).toBeTruthy();
    expect(view.queryByTestId("company-tab-documents")).toBeNull();
    expect(view.getByTestId("company-tab-usine")).toBeTruthy();
    fireEvent.press(view.getByTestId("company-group-conformite"));
    expect(onChange).toHaveBeenCalledWith("documents");
    view.rerender(<CompanyNav tab="grumes" labels={labels} onChange={onChange} areas={{ felling: true, mill: false }} />);
    expect(view.queryByTestId("company-tab-usine")).toBeNull();
  });

  it("shows the documents each administration delivers and their legal basis", async () => {
    const view = render(<AuthoritiesScreen />);
    await flush();
    expect(view.getByTestId("authorities-screen")).toHaveTextContent(/le Ministère les vérifie et les suit ici/);
    expect(view.getByTestId("authority-DGF")).toHaveTextContent(/2 à vérifier/);
    expect(view.getByTestId("authority-ANPN")).toHaveTextContent(/Permis CITES/);
  });
});
