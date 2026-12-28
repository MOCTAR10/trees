import { act, fireEvent, render } from "@testing-library/react-native";
import React from "react";

const mockAnimate = jest.fn();

jest.mock("react-native-maps", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  const MapView = ReactLib.forwardRef((props: any, ref: any) => {
    ReactLib.useImperativeHandle(ref, () => ({ animateToRegion: mockAnimate }));
    return ReactLib.createElement(View, { testID: props.testID }, props.children);
  });
  const leaf = (name: string) => (props: any) =>
    ReactLib.createElement(View, { testID: props.testID ?? name, ...props }, props.children);
  return { __esModule: true, default: MapView, Marker: leaf("marker"), Polygon: leaf("polygon") };
});

jest.mock("../src/api/client", () => ({ getAacField: jest.fn() }));

import * as client from "../src/api/client";
import { AacField } from "../src/api/client";
import AacFieldScreen from "../src/screens/AacFieldScreen";

const mocked = client as jest.Mocked<typeof client>;

const tree = { species_scientific_name: "Aucoumea klaineana", status: "inventorie", measured_dbh_cm: null, latitude: null, longitude: null, measured: false, measured_by_me: false };

function field(overrides: Partial<AacField> = {}): AacField {
  return {
    id: 25,
    label: "AAC 2026-01",
    status: "ouvert",
    campaign_year: 2026,
    surface_ha: 1200,
    ufa_label: "UFA Démo 1",
    title_reference: "DEMO-CFAD-01",
    geometry: { type: "Polygon", coordinates: [[[11.4, -0.3], [11.6, -0.3], [11.6, -0.1], [11.4, -0.3]]] },
    trees: [
      { ...tree, id: 2, tree_code: "GA-002", latitude: -0.21, longitude: 11.51 },
      { ...tree, id: 3, tree_code: "GA-003" },
      { ...tree, id: 1, tree_code: "GA-001", painted_number: "12", measured_dbh_cm: 82, latitude: -0.2, longitude: 11.5, measured: true, measured_by_me: true },
    ],
    progress: { measured: 1, total: 3 },
    team: [{ user_id: 15, display_name: "Nzé Obiang", first_name: "Nzé", last_name: "Obiang", scans: 1 }],
    ...overrides,
  };
}

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

describe("AacFieldScreen", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the outline, the trees by state, the team, and scans in the AAC", async () => {
    mocked.getAacField.mockResolvedValue(field());
    const onScan = jest.fn();
    const view = render(<AacFieldScreen id={25} onBack={jest.fn()} onScan={onScan} />);
    await flush();
    expect(view.getByTestId("aac-title")).toHaveTextContent("UFA Démo 1 · DEMO-CFAD-01 · 2026");
    expect(view.getByTestId("aac-progress")).toHaveTextContent("1/3");
    expect(view.getByTestId("aac-marker-1").props.pinColor).toBe("#2C64A6");
    expect(view.queryByTestId("aac-marker-3")).toBeNull();
    fireEvent.press(view.getByTestId("aac-tree-2"));
    expect(mockAnimate).toHaveBeenCalled();
    fireEvent.press(view.getByText("Mesurés (1)"));
    expect(view.getByTestId("aac-tree-1")).toHaveTextContent(/n° 12.*Par moi/);
    expect(view.getByTestId("aac-member-15")).toHaveTextContent(/Nzé Obiang.*1 scan/);
    fireEvent.press(view.getByTestId("aac-scan"));
    expect(onScan).toHaveBeenCalledWith({ id: 25, title: "AAC 2026-01", aac: true });
  });

  it("offers no scan on the web nor in a closed AAC, and says when it is empty", async () => {
    mocked.getAacField.mockResolvedValue(field({ status: "ferme", trees: [], team: [], progress: { measured: 0, total: 0 } }));
    const view = render(<AacFieldScreen id={25} onBack={jest.fn()} onScan={jest.fn()} />);
    await flush();
    expect(view.queryByTestId("aac-scan")).toBeNull();
    expect(view.getByTestId("aac-list-empty")).toHaveTextContent("Aucun arbre inventorié dans cette AAC.");
    expect(view.getByText("Aucun agent affecté à cette AAC.")).toBeTruthy();
    view.unmount();
    mocked.getAacField.mockResolvedValue(field());
    const web = render(<AacFieldScreen id={25} onBack={jest.fn()} />);
    await flush();
    expect(web.queryByTestId("aac-scan")).toBeNull();
  });

  it("offers a retry when the AAC cannot be loaded", async () => {
    mocked.getAacField.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(field());
    const view = render(<AacFieldScreen id={25} onBack={jest.fn()} />);
    await flush();
    fireEvent.press(view.getByText("Réessayer"));
    await flush();
    expect(view.getByTestId("aac-screen")).toBeTruthy();
  });
});
