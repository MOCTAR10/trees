import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import CompanyFelling from "../src/components/CompanyFelling";

const mocked = client as jest.Mocked<typeof client>;
const aac = {
  id: 1,
  label: "AAC 2026-1",
  status: "ouvert",
  campaign_year: 2026,
  ufa_label: "UFA 1",
  title_id: 5,
  title_type: "CFAD",
  title_reference: "CFAD-01",
  blocker: null,
  authorization: null,
  to_fell: 12,
  kept: 3,
  felled: 1,
};

describe("CompanyFelling", () => {
  it("shows each AAC with its trees; the felling book only once trees are cut", async () => {
    mocked.listProofFiles.mockResolvedValue([]);
    mocked.listFellingAacOptions.mockResolvedValue([
      aac,
      { ...aac, id: 2, label: "AAC 2026-2", blocker: "no_authorization", to_fell: 0, kept: 0, felled: 0 },
    ]);
    const onImport = jest.fn();
    const onFollow = jest.fn();
    const view = render(<CompanyFelling onImport={onImport} onFollow={onFollow} />);
    await waitFor(() => expect(view.getByTestId("felling-aac-1")).toHaveTextContent(/12 à abattre · 3 à préserver · 1 abattu/));
    expect(view.getByTestId("felling-log-1")).toBeTruthy();
    expect(view.getByTestId("felling-aac-2")).toHaveTextContent(/Abattage bloqué.*Aucune autorisation vérifiée.*Aucun arbre inventorié/);
    expect(view.queryByTestId("felling-log-2")).toBeNull();
    expect(mocked.listProofFiles).toHaveBeenCalledWith("aac_felling_log", 1);
    fireEvent.press(view.getByTestId("import-inventory"));
    fireEvent.press(view.getByTestId("felling-follow"));
    expect(onImport).toHaveBeenCalled();
    expect(onFollow).toHaveBeenCalled();
  });
});
