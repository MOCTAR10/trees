import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";
import * as pdf from "../src/pdf";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import FiscalScreen from "../src/screens/ministry/FiscalScreen";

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

const SUMMARY: client.CommunitySummary = {
  by_status: [{ status: "actif", count: 1, contribution_fcfa: 800_000 }],
  total_count: 1,
  total_contribution_fcfa: 800_000,
};

describe("FiscalScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.listTitles.mockResolvedValue(TITLES);
    mocked.listTaxDues.mockResolvedValue(DUES);
    mocked.listCommunityAgreements.mockResolvedValue(AGREEMENTS);
    mocked.communitySummary.mockResolvedValue(SUMMARY);
    mocked.listEudrDiligence.mockResolvedValue(DILIGENCE);
    mockedPdf.exportDiligencePdf.mockResolvedValue("file://diligence.pdf");
    mockedPdf.sharePdf.mockResolvedValue(undefined);
  });

  it("declares a tax due for a title", async () => {
    mocked.createTaxDue.mockResolvedValue(DUES[0]);

    const { getByTestId, getByText } = render(<FiscalScreen />);
    await waitFor(() => expect(getByTestId("new-due")).toBeTruthy());

    fireEvent.press(getByTestId("new-due"));
    await waitFor(() => expect(getByTestId("title-30")).toBeTruthy());
    fireEvent.press(getByTestId("title-30"));
    fireEvent.changeText(getByTestId("due-amount"), "1500000");
    fireEvent.press(getByTestId("due-submit"));

    await waitFor(() =>
      expect(mocked.createTaxDue).toHaveBeenCalledWith(
        expect.objectContaining({
          title_id: 30,
          tax_type: "superficie",
          amount_fcfa: 1_500_000,
        }),
      ),
    );
  });

  it("holds the optional certificates, and comes back to them after one was opened", async () => {
    mocked.listCertifications.mockResolvedValue([
      { id: 7, org_id: 10, org_name: "Bois SA", title_id: 30, title_label: "T-1", scheme: "FSC", cert_type: "gestion_durable", certificate_ref: "FSC-7", surface_ha: 1000, valid_from: null, valid_to: null, status: "actif", created_at: "2026-01-01" } as client.Certification,
    ]);
    const onTab = jest.fn();
    const onOpen = jest.fn();
    const first = render(<FiscalScreen onTab={onTab} />);
    fireEvent.press(await first.findByText("Certificats (facultatif)"));
    expect(onTab).toHaveBeenCalledWith("certs");
    first.unmount();
    const view = render(<FiscalScreen initialTab="certs" onOpenCertification={onOpen} />);
    await waitFor(() => expect(view.getByTestId("certificate-7")).toBeTruthy());
    expect(view.getByTestId("certificate-optional")).toHaveTextContent(/Facultatif.*pas pour le droit de couper/);
    fireEvent.press(view.getByTestId("certificate-7"));
    expect(onOpen).toHaveBeenCalledWith(7);
  });

  it("decides a CCC/FDL agreement", async () => {
    mocked.decideCommunityAgreement.mockResolvedValue({ ...AGREEMENTS[0], status: "suspendu" });

    const { getByTestId, getByText } = render(<FiscalScreen />);
    fireEvent.press(getByText("Communautés"));
    await waitFor(() => expect(getByTestId("decide-agreement-5")).toBeTruthy());

    fireEvent.press(getByTestId("decide-agreement-5"));
    fireEvent.press(getByTestId("agreement-status-suspendu"));
    fireEvent.press(getByTestId("agreement-decision-submit"));

    await waitFor(() =>
      expect(mocked.decideCommunityAgreement).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ status: "suspendu" }),
      ),
    );
  });

  it("only follows an EUDR diligence: no decision is offered", async () => {
    const view = render(<FiscalScreen />);
    fireEvent.press(view.getByText("Diligence EUDR"));
    fireEvent.press(await view.findByTestId("decide-diligence-7"));
    expect(view.getByTestId("diligence-sheet")).toHaveTextContent(/Positions manquantes.*Suivi seulement/);
    expect(view.queryByTestId("eudr-decision-submit")).toBeNull();
  });

  it("concludes on a receipt after opening it, and computes no amount", async () => {
    mocked.listTaxDues.mockResolvedValue([
      { ...DUES[0], id: 2, status: "en_retard" },
      { ...DUES[0], status: "a_verifier", receipt_id: 9, receipt_ref: "Q-1", receipt_amount_fcfa: 1_500_000, paid_at: "2026-05-01" },
    ]);
    mocked.listProofFiles.mockResolvedValue([]);
    mocked.verifyTaxReceipt.mockResolvedValue(undefined);
    mocked.listTaxes.mockResolvedValue([{ id: 12, due_id: null, tax_type: "transformation", status: "a_verifier", amount_fcfa: 5, period_year: 2026 } as client.TaxReceipt]);
    const view = render(<FiscalScreen />);
    expect(await view.findByTestId("due--12")).toBeTruthy();
    fireEvent.press(await view.findByTestId("due-2"));
    expect(view.getByTestId("due-sheet")).toHaveTextContent(/article 283/);
    expect(view.queryByTestId("receipt-accept")).toBeNull();
    fireEvent.press(view.getByTestId("due-1"));
    fireEvent.press(await view.findByTestId("receipt-refuse"));
    expect(mocked.verifyTaxReceipt).not.toHaveBeenCalled();
    fireEvent.changeText(view.getByTestId("receipt-motif"), "Illisible");
    fireEvent.press(view.getByTestId("receipt-refuse"));
    await waitFor(() => expect(mocked.verifyTaxReceipt).toHaveBeenCalledWith(9, { status: "non_conforme", motif: "Illisible" }));
  });

  it("verifies the agreement a company filed", async () => {
    mocked.listCommunityAgreements.mockResolvedValue([{ ...AGREEMENTS[0], status: "soumis", fdl_rate_fcfa_m3: null, contribution_fcfa: null }]);
    mocked.listProofFiles.mockResolvedValue([]);
    mocked.decideCommunityAgreement.mockResolvedValue(AGREEMENTS[0]);
    const view = render(<FiscalScreen />);
    fireEvent.press(view.getByText("Communautés"));
    fireEvent.press(await view.findByTestId("decide-agreement-5"));
    expect(view.queryByTestId("agreement-status-suspendu")).toBeNull();
    fireEvent.press(view.getByTestId("agreement-decision-submit"));
    expect(mocked.decideCommunityAgreement).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId("agreement-status-actif"));
    fireEvent.press(view.getByTestId("agreement-decision-submit"));
    await waitFor(() => expect(mocked.decideCommunityAgreement).toHaveBeenCalledWith(5, { status: "actif", motif: null }));
  });

  it("exports an EUDR diligence PDF", async () => {
    const { getByTestId, getByText } = render(<FiscalScreen />);
    fireEvent.press(getByText("Diligence EUDR"));
    await waitFor(() => expect(getByTestId("decide-diligence-7")).toBeTruthy());
    fireEvent.press(getByTestId("decide-diligence-7"));

    fireEvent.press(getByTestId("diligence-pdf-7"));
    await waitFor(() => expect(mockedPdf.exportDiligencePdf).toHaveBeenCalledWith(7));
    expect(mockedPdf.sharePdf).toHaveBeenCalledWith("file://diligence.pdf");
  });
});
