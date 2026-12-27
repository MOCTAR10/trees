import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");
jest.mock("../src/pdf");

import TitleScreen from "../src/screens/ministry/TitleScreen";
import TitlesScreen, { daysUntil } from "../src/screens/ministry/TitlesScreen";

const mocked = client as jest.Mocked<typeof client>;

const entry: client.TitleEntry = {
  id: 30,
  title_type: "CFAD",
  reference: "HO-01",
  status: "actif",
  zone: "permanent",
  surface_ha: 5000,
  created_at: "2026-01-01",
  exploration_start: null,
  exploration_end: null,
  pa_approved_at: null,
  grant_ref: null,
  grant_date: null,
  decision_motif: null,
  decided_at: null,
  holder_org_id: 10,
  holder_name: "Bois SA",
  province_code: "GA-2",
  province_source: "manuel",
  province_name: "Haut-Ogooué",
  aac: 2,
  aac_open: 1,
  ends_at: "2041-08-23",
  pending: 1,
};
const request: client.TitleEntry = {
  ...entry,
  id: 31,
  title_type: "PGG",
  reference: "NY-01",
  status: "demande",
  holder_name: "Nyanga Bois",
  ends_at: null,
  province_code: null,
  province_name: null,
};

const convention = {
  id: 5,
  convention_type: "definitive" as const,
  reference: "CD-1",
  signed_at: "2026-08-27",
  start_date: "2026-08-27",
  end_date: "2041-08-23",
  surface_ha: null,
  status: "active" as const,
  attestation_ref: null,
  attestation_issued_at: null,
  document_id: null,
  attestation_document_id: null,
  decision_motif: null,
};
const block: client.TitleBlock = {
  id: 90,
  ufa_id: 40,
  label: "AAC 2026",
  campaign_year: 2026,
  surface_ha: 2400,
  possibility_m3: 18000,
  origin: "plan_amenagement",
  status: "autorise",
  pao_reference: "PAO-1",
  opened_at: null,
  closed_at: null,
  close_by: null,
  permit_verified: false,
};
const sheet: client.TitleSheet = {
  ...entry,
  act: null,
  conventions: [convention, { ...convention, id: 4, convention_type: "provisoire", reference: "CP-1", end_date: "2022-10-12" }],
  units: [{ id: 40, label: "UFA 1", surface_ha: 3000, plan_amenagement_ref: null, rotation_years: null, aacs: [block, { ...block, id: 91, label: "AAC 2025", permit_verified: true }] }],
  pieces: [],
  pending: [
    { id: 7, type: "pao", label: "PAO · AAC 2026", org_name: "Bois SA", created_at: null, authority: "DP", province_code: null, province_name: null },
  ],
};

const open = (over: Partial<client.TitleSheet> = {}) => {
  mocked.getTitleSheet.mockResolvedValue({ ...sheet, ...over });
  const props = { onBack: jest.fn(), onOpenItem: jest.fn(), onOpenOrganisation: jest.fn() };
  return { ...render(<TitleScreen id={30} {...props} />), ...props };
};

beforeEach(() => {
  jest.clearAllMocks();
  mocked.getProvinces.mockResolvedValue([]);
  mocked.getOrganisationDirectory.mockResolvedValue([]);
});

describe("Register of titles", () => {
  it("lists, filters by situation and opens a title", async () => {
    mocked.getTitlesRegister.mockResolvedValue([entry, request]);
    const onOpen = jest.fn();
    const view = render(<TitlesScreen onOpen={onOpen} />);
    await waitFor(() => expect(view.getByTestId("title-30")).toBeTruthy());
    fireEvent.press(view.getByTestId("title-state-demande"));
    expect(view.queryByTestId("title-30")).toBeNull();
    fireEvent.press(view.getByTestId("title-31"));
    expect(onOpen).toHaveBeenCalledWith(31);
  });

  it("finds a title by its holder", async () => {
    mocked.getTitlesRegister.mockResolvedValue([entry, request]);
    const view = render(<TitlesScreen onOpen={jest.fn()} />);
    await waitFor(() => expect(view.getByTestId("title-30")).toBeTruthy());
    fireEvent.changeText(view.getByTestId("title-search"), "nyanga");
    expect(view.queryByTestId("title-30")).toBeNull();
    expect(view.getByTestId("title-31")).toBeTruthy();
  });

  it("counts whole days to a date", () => {
    const now = new Date("2026-12-26T10:00:00");
    expect(daysUntil("2026-12-26", now)).toBe(0);
    expect(daysUntil("2026-12-27", now)).toBe(1);
    expect(daysUntil("2026-12-25", now)).toBe(-1);
  });
});

describe("File of a title", () => {
  it("sends a pending file to the decision page", async () => {
    const view = open();
    fireEvent.press(await view.findByTestId("title-pending-pao-7"));
    expect(view.onOpenItem).toHaveBeenCalledWith("pao", 7);
  });

  it("requires a reason before ending a title", async () => {
    mocked.decideTitle.mockResolvedValue({ id: 30, title_type: "CFAD", reference: "HO-01", status: "retire" });
    const view = open();
    fireEvent.press(await view.findByTestId("title-end"));
    expect(view.queryByTestId("end-act-rejete")).toBeNull();
    fireEvent.press(view.getByTestId("end-act-confirm"));
    expect(mocked.decideTitle).not.toHaveBeenCalled();
    expect(view.getByText("Le motif est obligatoire.")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("end-act-motif"), "Abandon");
    fireEvent.press(view.getByTestId("end-act-confirm"));
    await waitFor(() => expect(mocked.decideTitle).toHaveBeenCalledWith(30, "retire", "Abandon"));
  });

  it("closes only the convention in force", async () => {
    const view = open();
    await view.findByTestId("convention-end-5");
    expect(view.queryByTestId("convention-end-4")).toBeNull();
    expect(view.getByText("Remplacée")).toBeTruthy();
  });

  it("opens a cut block only once its permit is verified", async () => {
    const view = open();
    await view.findByTestId("aac-90");
    expect(view.queryByTestId("aac-open-90")).toBeNull();
    fireEvent.press(view.getByTestId("aac-open-91"));
    fireEvent.press(view.getByTestId("end-act-confirm"));
    expect(mocked.actOnAac).not.toHaveBeenCalled();
    fireEvent.changeText(view.getByTestId("end-act-on"), "02122026");
    fireEvent.press(view.getByTestId("end-act-confirm"));
    await waitFor(() => expect(mocked.actOnAac).toHaveBeenCalledWith(91, { action: "ouvrir", on: "2026-12-02" }));
  });

  it("moves a title by hand only when no convention exists for its type", async () => {
    const concession = open({ status: "provisoire" });
    await concession.findByTestId("title-end");
    expect(concession.queryByTestId("title-advance")).toBeNull();
    concession.unmount();
    const permit = open({ title_type: "PFA", status: "provisoire", conventions: [] });
    fireEvent.press(await permit.findByTestId("title-advance"));
    fireEvent.changeText(permit.getByTestId("end-act-reference"), "ARR-12");
    fireEvent.changeText(permit.getByTestId("end-act-issued_at"), "03/11/2026");
    fireEvent.press(permit.getByTestId("end-act-confirm"));
    await waitFor(() =>
      expect(mocked.decideTitle).toHaveBeenCalledWith(30, "actif", null, { reference: "ARR-12", issued_at: "2026-11-03" }),
    );
  });

  it("draws only the steps of the type of title", async () => {
    const view = open({ title_type: "PFA", status: "actif", conventions: [] });
    const steps = await view.findByTestId("title-steps");
    expect(steps).toHaveTextContent(/Demande.*En vigueur/);
    expect(steps).not.toHaveTextContent(/Exploration|Provisoire/);
  });

  it("shows why a title ended, with nothing left to decide", async () => {
    const view = open({ status: "rejete", decision_motif: "Surface non conforme", conventions: [] });
    await view.findByTestId("title-ended");
    expect(view.getByText("Surface non conforme")).toBeTruthy();
    expect(view.queryByTestId("title-end")).toBeNull();
    expect(view.queryByTestId("title-add-unit")).toBeNull();
  });
});
