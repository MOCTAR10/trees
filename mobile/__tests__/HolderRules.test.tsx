import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

import * as client from "../src/api/client";

jest.mock("../src/api/client");

import OrganisationForm from "../src/screens/ministry/OrganisationForm";
import { RegisterTitle } from "../src/screens/ministry/TitleForms";
import { permittedTypes } from "../src/utils/titleTypes";

const mocked = client as jest.Mocked<typeof client>;
const trader = { id: 4, org_type: "entreprise", name: "Négociant", profile_code: "negoce_export", profile_label: "Négoce / Export", allowed_title_types: [], is_national: null } as never;
const community = { id: 5, org_type: "communaute", name: "Village", profile_code: "fc", profile_label: "Forêt communautaire", allowed_title_types: ["FC"], is_national: null } as never;
const forester = { id: 6, org_type: "entreprise", name: "Société", profile_code: "exp", profile_label: "Exploitant", allowed_title_types: ["CFAD", "PFA", "PGG"], is_national: null } as never;

describe("who may hold which title", () => {
  beforeEach(() => jest.clearAllMocks());

  it("keeps the types of the profile, PFA and PGG for nationals", () => {
    const allowed_title_types = ["CFAD", "PFA", "PGG"] as client.TitleType[];
    expect(permittedTypes({ allowed_title_types, is_national: null })).toEqual(["CFAD", "PFA", "PGG"]);
    expect(permittedTypes({ allowed_title_types, is_national: false })).toEqual(["CFAD"]);
    expect(permittedTypes({ allowed_title_types: null })).toEqual([]);
  });

  it("registers no title for a trader", async () => {
    const view = render(<RegisterTitle visible holder={trader} provinces={[]} onClose={jest.fn()} onDone={jest.fn()} />);
    expect(view.queryByTestId("title-register-type-CFAD")).toBeNull();
    expect(view.queryByTestId("title-register-ref")).toBeNull();
    fireEvent.press(view.getByTestId("title-register-submit"));
    expect(mocked.registerTitle).not.toHaveBeenCalled();
  });

  it("starts from the title a community may hold", async () => {
    mocked.registerTitle.mockResolvedValue({ id: 9 } as never);
    const view = render(<RegisterTitle visible holder={community} provinces={[]} onClose={jest.fn()} onDone={jest.fn()} />);
    expect(view.queryByTestId("title-register-type-CFAD")).toBeNull();
    fireEvent.press(view.getByTestId("title-register-submit"));
    await waitFor(() => expect(mocked.registerTitle).toHaveBeenCalledWith(expect.objectContaining({ holder_org_id: 5, title_type: "FC", zone: "rural" })));
  });

  it("records the nationality only when it is chosen", async () => {
    mocked.listOrgProfiles.mockResolvedValue([{ code: "exp", label: "Exploitant", org_type: "entreprise" }] as never);
    mocked.updateOrganisation.mockResolvedValue({});
    const view = render(<OrganisationForm visible org={forester} onClose={jest.fn()} onDone={jest.fn()} />);
    await view.findByTestId("org-form-profile-exp");
    fireEvent.press(view.getByTestId("org-form-submit"));
    await waitFor(() => expect(mocked.updateOrganisation).toHaveBeenCalledWith(6, expect.objectContaining({ is_national: null })));
    fireEvent.press(view.getByTestId("org-form-national-yes"));
    fireEvent.press(view.getByTestId("org-form-submit"));
    await waitFor(() => expect(mocked.updateOrganisation).toHaveBeenLastCalledWith(6, expect.objectContaining({ is_national: true })));
  });
});
