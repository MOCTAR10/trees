import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");
jest.mock("../src/utils/pickProof");

import CompanyCertifications from "../src/components/CompanyCertifications";
import { isoFromFr, maskDate } from "../src/utils/dates";
import { pickProof } from "../src/utils/pickProof";

const mocked = client as jest.Mocked<typeof client>;
const document = { name: "pafc.pdf", blob: {} as Blob };

const held = { id: 5, title_type: "CFAD", reference: "HO-01", surface_ha: 118500, status: "actif" } as client.ForestTitle;
const refused: client.Certification = {
  id: 900,
  org_id: 10,
  title_id: 5,
  title_label: "CFAD · HO-01",
  scheme: "FSC",
  cert_type: "gestion_durable",
  certificate_ref: "FSC-1",
  surface_ha: 5000,
  valid_from: null,
  valid_to: "2099-01-01",
  status: "rejete",
  decision_motif: "Numéro illisible",
  has_file: true,
  created_at: "2026-01-01T00:00:00Z",
};

describe("CompanyCertifications", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.listProofFiles.mockResolvedValue([]);
    mocked.myTitles.mockResolvedValue([held]);
    mocked.declareCertification.mockResolvedValue({ ...refused, id: 901, status: "soumis" });
    (pickProof as jest.Mock).mockResolvedValue(document);
  });

  it("files a certificate with its document, in French dates", async () => {
    mocked.listCertifications.mockResolvedValue([]);
    mocked.attachProofFile.mockResolvedValue({} as client.ProofFile);
    const view = render(<CompanyCertifications />);
    await waitFor(() => expect(view.getByText("Aucun certificat déposé.")).toBeTruthy());

    fireEvent.press(view.getByTestId("cert-new"));
    fireEvent.press(view.getByTestId("cert-scheme-PAFC"));
    fireEvent.press(view.getByTestId("certificate-form-submit"));
    expect(view.getByText("Indiquez le numéro du certificat.")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("cert-reference"), "PAFC-1");
    fireEvent.changeText(view.getByTestId("cert-to"), "03022027");
    fireEvent.press(view.getByTestId("certificate-form-submit"));
    expect(view.getByText("Joignez le certificat.")).toBeTruthy();
    expect(mocked.declareCertification).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId("cert-file"));
    await waitFor(() => expect(view.getByTestId("cert-file-name")).toHaveTextContent("pafc.pdf"));
    fireEvent.press(view.getByTestId("certificate-form-submit"));
    await waitFor(() => expect(view.getByTestId("cert-message")).toHaveTextContent(/Le Ministère va le vérifier/));
    expect(mocked.declareCertification).toHaveBeenCalledWith(
      expect.objectContaining({ scheme: "PAFC", cert_type: "gestion_durable", title_id: 5, surface_ha: 118500, valid_from: null, valid_to: "2027-02-03" }),
    );
    expect(mocked.attachProofFile).toHaveBeenCalledWith("certification", 901, document);
  });

  it("says so when the certificate is recorded but its document could not be sent", async () => {
    mocked.listCertifications.mockResolvedValue([refused]);
    mocked.attachProofFile.mockRejectedValue(new Error("réseau"));
    const view = render(<CompanyCertifications />);
    await waitFor(() => expect(view.getByTestId("cert-renew-900")).toBeTruthy());
    expect(view.getByText("Numéro illisible")).toBeTruthy();

    fireEvent.press(view.getByTestId("cert-renew-900"));
    fireEvent.changeText(view.getByTestId("cert-reference"), "FSC-2");
    fireEvent.changeText(view.getByTestId("cert-to"), "01/01/2099");
    fireEvent.press(view.getByTestId("cert-file"));
    await waitFor(() => expect(view.getByTestId("cert-file-name")).toBeTruthy());
    fireEvent.press(view.getByTestId("certificate-form-submit"));
    await waitFor(() => expect(view.getByTestId("cert-message")).toHaveTextContent(/n'a pas pu être joint/));
    expect(mocked.declareCertification).toHaveBeenCalledWith(expect.objectContaining({ title_id: 5, surface_ha: 5000 }));
  });

  it("asks nothing more about a certificate once a newer one was filed", async () => {
    mocked.listCertifications.mockResolvedValue([{ ...refused, id: 901, status: "soumis", decision_motif: null }, refused]);
    const view = render(<CompanyCertifications />);
    await waitFor(() => expect(view.getByTestId("cert-900")).toBeTruthy());
    expect(view.queryByTestId("cert-renew-900")).toBeNull();
    expect(view.getByText("Un certificat plus récent a été déposé.")).toBeTruthy();
  });
});

describe("French dates", () => {
  it("adds the slashes and refuses a day that does not exist", () => {
    expect(maskDate("0302")).toBe("03/02");
    expect(maskDate("03022027")).toBe("03/02/2027");
    expect(isoFromFr("03/02/2027")).toBe("2027-02-03");
    expect(isoFromFr("31/02/2027")).toBeNull();
    expect(isoFromFr("3/2/27")).toBeNull();
  });
});
