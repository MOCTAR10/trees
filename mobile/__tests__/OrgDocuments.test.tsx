import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/utils/pickProof", () => ({ pickProof: jest.fn() }));

import { pickProof } from "../src/utils/pickProof";
import OrgDocuments from "../src/components/OrgDocuments";

const mocked = client as jest.Mocked<typeof client>;

const org = {
  id: 10,
  org_type: "entreprise" as const,
  name: "Bois SA",
  legal_form: null,
  registration_no: "RCCM-1",
  tax_id: null,
  email: null,
  phone: null,
  address: null,
  profile_code: "exploitant_forestier",
  profile_label: "Exploitant forestier",
  is_active: true,
  created_at: "now",
};

describe("OrgDocuments", () => {
  beforeEach(() => jest.clearAllMocks());

  it("renders the checklist and submits a document", async () => {
    mocked.myOrganization.mockResolvedValue({
      organization: org,
      checklist: [
        { doc_type: "agrement_exploitation", label: "Agrément exploitation", status: "manquant" },
      ],
    });
    mocked.uploadDocument.mockResolvedValue({
      id: 1,
      scope_type: "company",
      scope_id: 10,
      doc_type: "agrement_exploitation",
      authority: null,
      reference: "AGR-1",
      issued_at: null,
      expires_at: null,
      status: "soumis",
      created_at: "now",
    });

    const { getByText, getByTestId} = render(<OrgDocuments />);
    await waitFor(() => expect(getByText("Bois SA")).toBeTruthy());

    expect(getByText("Agrément exploitation")).toBeTruthy();
    expect(getByText("À fournir")).toBeTruthy();

    fireEvent.press(getByTestId("doc-update-agrement_exploitation"));
    fireEvent.changeText(getByTestId("doc-reference"), "AGR-1");
    fireEvent.press(getByTestId("doc-submit"));
    expect(getByText("Joignez le document (PDF ou photo).")).toBeTruthy();
    expect(mocked.uploadDocument).not.toHaveBeenCalled();
    const file = { name: "agrement.pdf", blob: {} as Blob };
    (pickProof as jest.Mock).mockResolvedValue(file);
    fireEvent.press(getByTestId("doc-pick"));
    await waitFor(() => expect(getByText("agrement.pdf")).toBeTruthy());
    fireEvent.press(getByTestId("doc-submit"));

    await waitFor(() => expect(mocked.uploadDocument).toHaveBeenCalledTimes(1));
    expect(mocked.uploadDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        scope_type: "company",
        scope_id: 10,
        doc_type: "agrement_exploitation",
        reference: "AGR-1",
      }),
    );
    await waitFor(() => expect(getByText("Document transmis au Ministère.")).toBeTruthy());
    expect(mocked.attachProofFile).toHaveBeenCalledWith("document", 1, file);
  });

  it("files any legal document on the title it concerns", async () => {
    mocked.myOrganization.mockResolvedValue({ organization: org, checklist: [] });
    mocked.listDocumentTypes.mockResolvedValue([
      { code: "plan_amenagement", label: "Plan d'Aménagement", scope_type: "title", authority: "DGF", validity_months: 360, default_blocking: false, legal_ref: "Loi 016/01 art. 20" },
    ]);
    mocked.listMyDocuments.mockResolvedValue({ documents: [], targets: [{ scope_type: "title", id: 30, label: "CFAD 1" }] });
    mocked.uploadDocument.mockResolvedValue({ id: 9 } as never);
    (pickProof as jest.Mock).mockResolvedValue({ name: "plan.pdf", blob: {} as Blob });

    const view = render(<OrgDocuments />);
    await waitFor(() => expect(mocked.listMyDocuments).toHaveBeenCalled());
    fireEvent.press(await view.findByTestId("other-add"));
    expect(await view.findByText("Délivré par DGF · Loi 016/01 art. 20")).toBeTruthy();
    fireEvent.press(view.getByTestId("other-type-plan_amenagement"));
    fireEvent.press(view.getByTestId("other-target-30"));
    fireEvent.changeText(view.getByTestId("doc-reference"), "PA-1");
    fireEvent.press(view.getByTestId("doc-pick"));
    await view.findByText("plan.pdf");
    fireEvent.press(view.getByTestId("doc-submit"));
    await waitFor(() => expect(mocked.attachProofFile).toHaveBeenCalledWith("document", 9, expect.anything()));
    expect(mocked.uploadDocument).toHaveBeenCalledWith(expect.objectContaining({ scope_type: "title", scope_id: 30 }));
  });

  it("groups the pieces by what is left to do and files a refused one again at its place", async () => {
    const doc = (id: number, doc_type: string, status: string, more = {}) => ({
      id, scope_type: "title", scope_id: 30, doc_type, label: doc_type, reference: `R-${id}`, authority: null, issued_at: null,
      expires_at: null, status, created_at: "now", legal_ref: null, links: null, ...more,
    });
    mocked.myOrganization.mockResolvedValue({
      organization: org,
      checklist: [
        { doc_type: "plan_simple_gestion", label: "Plan simple de gestion", status: "valide", document_id: 5, record_type: "document", record_id: 5, scope_type: "title" },
        { doc_type: "certificat_annuel_exploitation_cae", label: "CAE", status: "manquant", scope_type: "aac" },
      ],
    });
    mocked.listDocumentTypes.mockResolvedValue([]);
    mocked.listMyDocuments.mockResolvedValue({
      targets: [{ scope_type: "title", id: 30, label: "FC 1" }],
      documents: [
        doc(5, "plan_simple_gestion", "valide"),
        doc(6, "permis_cites", "rejete", { notes: "Essence absente" }),
        doc(7, "autorisation_exploration", "valide", { expired: true, finished: true, expires_at: "2026-01-27" }),
        doc(8, "plan_gestion", "soumis"),
      ],
    } as never);
    mocked.uploadDocument.mockResolvedValue({ id: 6 } as never);
    (pickProof as jest.Mock).mockResolvedValue({ name: "cites.pdf", blob: {} as Blob });

    const view = render(<OrgDocuments />);
    await waitFor(() => expect(view.getByTestId("pieces-ok")).toHaveTextContent(/FC 1 · R-5 · Pièce requise/));
    expect(view.getByTestId("pieces-ok")).toHaveTextContent(/Étape terminée/);
    expect(view.getByTestId("pieces-wait")).toHaveTextContent(/plan_gestion/);
    expect(view.getByTestId("pieces-fix")).toHaveTextContent(/Motif : Essence absente/);
    expect(view.getByTestId("pieces-fix")).toHaveTextContent(/À déposer sur son AAC/);
    expect(view.queryByTestId("doc-update-certificat_annuel_exploitation_cae")).toBeNull();
    expect(view.queryByTestId("doc-update-plan_simple_gestion")).toBeNull();

    fireEvent.press(view.getByTestId("doc-update-permis_cites"));
    fireEvent.changeText(view.getByTestId("doc-reference"), "CITES-2");
    fireEvent.changeText(view.getByTestId("doc-issued"), "31/02/2026");
    fireEvent.press(view.getByTestId("doc-pick"));
    await view.findByText("cites.pdf");
    fireEvent.press(view.getByTestId("doc-submit"));
    expect(view.getByText("Date invalide : écrivez JJ/MM/AAAA.")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("doc-issued"), "28/02/2026");
    fireEvent.press(view.getByTestId("doc-submit"));
    await waitFor(() =>
      expect(mocked.uploadDocument).toHaveBeenCalledWith(
        expect.objectContaining({ scope_type: "title", scope_id: 30, doc_type: "permis_cites", issued_at: "2026-02-28" }),
      ),
    );
  });

  it("shows a friendly message when no organization is linked", async () => {
    mocked.myOrganization.mockRejectedValue(new Error("Organization 409"));
    const { getByText } = render(<OrgDocuments />);
    await waitFor(() =>
      expect(getByText(/Aucune organisation liée à ce compte/)).toBeTruthy(),
    );
  });
});
