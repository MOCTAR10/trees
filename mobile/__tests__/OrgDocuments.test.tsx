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

    const { getByText, getByTestId, getByPlaceholderText } = render(<OrgDocuments />);
    await waitFor(() => expect(getByText("Bois SA")).toBeTruthy());

    expect(getByText("Agrément exploitation")).toBeTruthy();
    expect(getByText("Manquant")).toBeTruthy();

    fireEvent.press(getByTestId("doc-update-agrement_exploitation"));
    fireEvent.changeText(getByPlaceholderText("Référence"), "AGR-1");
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
    fireEvent.changeText(view.getByPlaceholderText("Référence"), "PA-1");
    fireEvent.press(view.getByTestId("doc-pick"));
    await view.findByText("plan.pdf");
    fireEvent.press(view.getByTestId("doc-submit"));
    await waitFor(() => expect(mocked.attachProofFile).toHaveBeenCalledWith("document", 9, expect.anything()));
    expect(mocked.uploadDocument).toHaveBeenCalledWith(expect.objectContaining({ scope_type: "title", scope_id: 30 }));
  });

  it("shows a friendly message when no organization is linked", async () => {
    mocked.myOrganization.mockRejectedValue(new Error("Organization 409"));
    const { getByText } = render(<OrgDocuments />);
    await waitFor(() =>
      expect(getByText(/Aucune organisation liée à ce compte/)).toBeTruthy(),
    );
  });
});
