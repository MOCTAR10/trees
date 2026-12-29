import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");
jest.mock("../src/utils/pickProof", () => ({ pickProof: jest.fn(async () => ({ name: "ame.pdf", blob: {} })) }));

import AacAuthorizations from "../src/components/AacAuthorizations";

const mocked = client as jest.Mocked<typeof client>;

const submitted = {
  id: 701,
  aac_id: 40,
  authorization_type: "certificat_assiette" as const,
  reference: "CA-1",
  valid_from: null,
  valid_to: null,
  plan_document_id: null,
  status: "soumis" as const,
  created_at: "now",
};

const delivered = {
  ...submitted,
  id: 702,
  status: "delivre" as const,
  issued_at: "2026-01-05",
  verified_at: "2026-01-12T09:00:00Z",
};

describe("AacAuthorizations", () => {
  beforeEach(() => jest.clearAllMocks());

  it("never sends an empty authorization, and none on a closed AAC", async () => {
    mocked.listAuthorizations.mockResolvedValue([]);
    const view = render(<AacAuthorizations aacId={40} mode="company" />);
    fireEvent.press(await view.findByTestId("auth-request-40"));
    fireEvent.press(view.getByTestId("auth-request-submit"));
    expect(view.getByText("Indiquez la référence écrite sur l'autorisation.")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("auth-reference"), "AME-1");
    fireEvent.press(view.getByTestId("auth-request-submit"));
    expect(view.getByText("Indiquez les dates de validité écrites sur l'autorisation.")).toBeTruthy();
    expect(mocked.requestAuthorization).not.toHaveBeenCalled();
    view.rerender(<AacAuthorizations aacId={40} mode="company" closed />);
    expect(view.queryByTestId("auth-request-40")).toBeNull();
  });

  it("lets the Ministry deliver a submitted authorization", async () => {
    mocked.listAuthorizations.mockResolvedValue([submitted]);
    mocked.decideAuthorization.mockResolvedValue({ id: 701, aac_id: 40, status: "delivre" });

    const { getByText, getByTestId } = render(<AacAuthorizations aacId={40} mode="admin" />);
    await waitFor(() => expect(getByText("Certificat d'assiette")).toBeTruthy());

    fireEvent.press(getByTestId("auth-deliver-701"));
    await waitFor(() =>
      expect(mocked.decideAuthorization).toHaveBeenCalledWith(701, "delivre"),
    );
  });

  it("requires a motif before rejecting", async () => {
    mocked.listAuthorizations.mockResolvedValue([submitted]);
    mocked.decideAuthorization.mockResolvedValue({ id: 701, aac_id: 40, status: "rejete" });

    const { getByText, getByTestId, getByPlaceholderText } = render(
      <AacAuthorizations aacId={40} mode="admin" />,
    );
    await waitFor(() => expect(getByText("Certificat d'assiette")).toBeTruthy());

    fireEvent.press(getByTestId("auth-reject-701"));
    fireEvent.press(getByTestId("auth-motif-submit"));
    expect(mocked.decideAuthorization).not.toHaveBeenCalled();
    expect(getByText("Motif requis pour un rejet.")).toBeTruthy();

    fireEvent.changeText(
      getByPlaceholderText("Motif (requis pour un rejet)"),
      "Pièces incomplètes",
    );
    fireEvent.press(getByTestId("auth-motif-submit"));

    await waitFor(() =>
      expect(mocked.decideAuthorization).toHaveBeenCalledWith(701, "rejete", "Pièces incomplètes"),
    );
  });

  it("sends the dates read on the document, and refuses a day that does not exist", async () => {
    mocked.listAuthorizations.mockResolvedValue([]);
    mocked.requestAuthorization.mockResolvedValue(submitted);
    const view = render(<AacAuthorizations aacId={40} mode="company" />);
    fireEvent.press(await view.findByTestId("auth-request-40"));
    fireEvent.press(view.getByTestId("auth-type-cae"));
    fireEvent.changeText(view.getByTestId("auth-reference"), "CAE-1");
    fireEvent.changeText(view.getByTestId("auth-issued"), "31022026");
    fireEvent.press(view.getByTestId("auth-request-submit"));
    expect(mocked.requestAuthorization).not.toHaveBeenCalled();
    fireEvent.changeText(view.getByTestId("auth-issued"), "05012026");
    fireEvent.changeText(view.getByTestId("auth-from"), "10012026");
    fireEvent.changeText(view.getByTestId("auth-to"), "31122026");
    fireEvent.press(view.getByTestId("auth-file"));
    await view.findByText("ame.pdf");
    fireEvent.press(view.getByTestId("auth-request-submit"));
    await waitFor(() =>
      expect(mocked.requestAuthorization).toHaveBeenCalledWith(
        40,
        expect.objectContaining({ authorization_type: "cae", reference: "CAE-1", issued_at: "2026-01-05", valid_from: "2026-01-10", valid_to: "2026-12-31" }),
      ),
    );
    await waitFor(() => expect(mocked.attachProofFile).toHaveBeenCalledWith("authorization", 701, expect.anything()));
  });

  it("shows the date of the document apart from the date of its verification", async () => {
    mocked.listAuthorizations.mockResolvedValue([delivered]);
    const view = render(<AacAuthorizations aacId={40} mode="company" />);
    expect(await view.findByText("Vérifiée le 12/01/2026")).toBeTruthy();
    expect(view.getByText("Date du document : 05/01/2026")).toBeTruthy();
  });
});
