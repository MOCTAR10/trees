import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";
import * as pdf from "../src/pdf";

jest.mock("../src/api/client");
jest.mock("../src/pdf");
jest.mock("../src/utils/pickProof");

import { pickProof } from "../src/utils/pickProof";
import CompanyFiscal from "../src/components/CompanyFiscal";

const mocked = client as jest.Mocked<typeof client>;
const mockedPdf = pdf as jest.Mocked<typeof pdf>;

const TITLES: client.ForestTitle[] = [
  {
    id: 30,
    title_type: "CFAD",
    reference: "T-1",
    surface_ha: 1000,
    status: "actif",
    created_at: "2026-01-01",
  },
];

const DUES: client.TaxDue[] = [
  {
    id: 1,
    org_id: 10,
    org_name: "Bois SA",
    title_id: 30,
    title_ref: "T-1",
    tax_type: "superficie",
    period_year: 2026,
    amount_fcfa: 1_500_000,
    due_at: "2026-06-30",
    notes: null,
    receipt_id: null,
    receipt_ref: null,
    paid_at: null,
    status: "du",
    created_at: "2026-01-02T10:00:00",
  },
];

const AGREEMENTS: client.CommunityAgreement[] = [
  {
    id: 5,
    title_id: 30,
    title_ref: "T-1",
    community_org_id: 40,
    community_name: "Village Mbe",
    ccc_ref: "CCC-1",
    ccc_signed_at: "2026-02-01",
    fdl_rate_fcfa_m3: 800,
    annual_volume_m3: 1000,
    contribution_fcfa: 800_000,
    cgsp_minutes_document_id: null,
    status: "actif",
    created_at: "2026-02-01T10:00:00",
  },
];

const DILIGENCE: client.EudrDiligence[] = [
  {
    id: 7,
    org_id: 10,
    org_name: "Bois SA",
    title_id: 30,
    title_ref: "T-1",
    parcel_label: "Parcelle Nord",
    parcel_wkt: "POLYGON((0 0, 1 0, 1 1, 0 0))",
    consultation_document_id: null,
    geolocated_stem_count: 2,
    felled_stem_count: 3,
    inside_parcel_stem_count: 2,
    outside_parcel_stem_count: 0,
    declared_volume_m3: 42,
    notes: null,
    created_at: "2026-03-01T10:00:00",
  },
];

describe("CompanyFiscal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (pickProof as jest.Mock).mockResolvedValue({ name: "document.pdf", blob: {} as Blob });
    mocked.attachProofFile.mockResolvedValue({} as client.ProofFile);
    mocked.listProofFiles.mockResolvedValue([]);
    mocked.myTitles.mockResolvedValue(TITLES);
    mocked.listCommunities.mockResolvedValue([{ id: 40, name: "Village Mbe", address: null }]);
    mocked.listTaxDues.mockResolvedValue(DUES);
    mocked.listTaxes.mockResolvedValue([]);
    mocked.listMyDocuments.mockResolvedValue({ documents: [], targets: [] });
    mocked.listCommunityAgreements.mockResolvedValue(AGREEMENTS);
    mocked.listEudrDiligence.mockResolvedValue(DILIGENCE);
    mocked.listFellingAacOptions.mockResolvedValue([{ id: 40, label: "AAC 2026-1", title_id: 30 }] as never);
    mockedPdf.exportDiligencePdf.mockResolvedValue("file://diligence.pdf");
    mockedPdf.sharePdf.mockResolvedValue(undefined);
  });

  it("sends a receipt only with its reference, its date and its file", async () => {
    mocked.settleTaxDue.mockResolvedValue({ ...DUES[0], status: "a_verifier", receipt_id: 9, receipt_ref: "Q-1" });
    const view = render(<CompanyFiscal />);
    fireEvent.press(await view.findByTestId("settle-1"));
    fireEvent.changeText(view.getByTestId("receipt-reference"), "Q-1");
    fireEvent.changeText(view.getByTestId("receipt-amount"), "1500000");
    fireEvent.changeText(view.getByTestId("receipt-date"), "01/05/2026");
    fireEvent.press(view.getByTestId("receipt-submit"));
    await waitFor(() => expect(view.getByText("Joignez la quittance.")).toBeTruthy());
    expect(mocked.settleTaxDue).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId("receipt-file"));
    await waitFor(() => expect(view.getByText("document.pdf")).toBeTruthy());
    fireEvent.press(view.getByTestId("receipt-submit"));
    await waitFor(() => expect(mocked.attachProofFile).toHaveBeenCalledWith("tax_receipt", 9, expect.anything()));
    expect(mocked.settleTaxDue).toHaveBeenCalledWith(1, { amount_fcfa: 1_500_000, receipt_ref: "Q-1", paid_at: "2026-05-01" });
  });

  it("shows each receipt once, whether it answers a due or was filed alone", async () => {
    const receipt = (id: number, more = {}) => ({ id, tax_type: "superficie", period_year: 2025, amount_fcfa: 900, receipt_ref: `Q-${id}`, paid_at: "2026-01-05", status: "paye", decision_motif: null, ...more });
    mocked.listTaxDues.mockResolvedValue([{ ...DUES[0], status: "paye", receipt_id: 9, receipt_ref: "Q-9" }]);
    mocked.listTaxes.mockResolvedValue([receipt(9), receipt(10, { status: "non_conforme", decision_motif: "Illisible" })] as never);
    const view = render(<CompanyFiscal />);
    expect(await view.findByTestId("receipt-10")).toHaveTextContent(/Motif : Illisible/);
    expect(view.getAllByTestId("receipt-9")).toHaveLength(1);
    expect(view.getByText("Aucune taxe à payer n'est notée.")).toBeTruthy();
  });

  it("files a signed agreement, with no preset contribution", async () => {
    mocked.createCommunityAgreement.mockResolvedValue(AGREEMENTS[0]);
    const view = render(<CompanyFiscal view="ccc" />);
    fireEvent.press(await view.findByTestId("new-agreement"));
    fireEvent.press(await view.findByTestId("community-40"));
    fireEvent.press(view.getByTestId("title-30"));
    fireEvent.changeText(view.getByTestId("agreement-date"), "01/02/2026");
    fireEvent.press(view.getByTestId("agreement-file"));
    await waitFor(() => expect(view.getByText("document.pdf")).toBeTruthy());
    fireEvent.press(view.getByTestId("agreement-submit"));
    await waitFor(() => expect(mocked.attachProofFile).toHaveBeenCalledWith("agreement", 5, expect.anything()));
    expect(mocked.createCommunityAgreement).toHaveBeenCalledWith(expect.objectContaining({ title_id: 30, community_org_id: 40, fdl_rate_fcfa_m3: null }));
  });

  it("submits an EUDR diligence with a parcel label", async () => {
    mocked.listEudrDiligence.mockResolvedValue([]);
    mocked.createEudrDiligence.mockResolvedValue(DILIGENCE[0]);

    const { getByTestId } = render(<CompanyFiscal view="eudr" />);
    await waitFor(() => expect(getByTestId("new-diligence")).toBeTruthy());

    fireEvent.press(getByTestId("new-diligence"));
    await waitFor(() => expect(getByTestId("diligence-aac-40")).toBeTruthy());
    fireEvent.press(getByTestId("diligence-aac-40"));
    expect(getByTestId("diligence-parcel").props.value).toBe("AAC 2026-1");
    fireEvent.changeText(getByTestId("diligence-parcel"), "Parcelle Nord");
    fireEvent.press(getByTestId("diligence-submit"));

    await waitFor(() =>
      expect(mocked.createEudrDiligence).toHaveBeenCalledWith(
        expect.objectContaining({ parcel_label: "Parcelle Nord", aac_id: 40, title_id: 30, parcel_wkt: null }),
      ),
    );
  });

  it("exports an EUDR diligence PDF", async () => {
    const { getByTestId } = render(<CompanyFiscal view="eudr" />);
    await waitFor(() => expect(getByTestId("diligence-pdf-7")).toBeTruthy());

    fireEvent.press(getByTestId("diligence-pdf-7"));
    await waitFor(() => expect(mockedPdf.exportDiligencePdf).toHaveBeenCalledWith(7));
    expect(mockedPdf.sharePdf).toHaveBeenCalledWith("file://diligence.pdf");
  });
});
