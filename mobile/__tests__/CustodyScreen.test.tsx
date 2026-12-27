import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-camera", () => ({
  CameraView: require("react").forwardRef((props: { onCameraReady?: () => void }, ref: unknown) => {
    const { useEffect, useImperativeHandle } = require("react");
    useImperativeHandle(ref, () => ({
      getAvailablePictureSizesAsync: async () => ["4000x3000", "1920x1080", "640x480"],
      takePictureAsync: async () => ({ uri: "file:///cache/arbre.jpg" }),
    }));
    useEffect(() => props.onCameraReady?.(), []);
    return null;
  }),
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}));

jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///doc/",
  makeDirectoryAsync: jest.fn(async () => undefined),
  copyAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
}));

jest.mock("expo-location", () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: -0.22, longitude: 11.5 } })),
}));

const tree = (over: Record<string, unknown> = {}) => ({
  tree_code: "GA-DEMO-004",
  painted_number: "4",
  status: "inventorie",
  status_label: "Inventorié",
  species_scientific_name: "Aucoumea klaineana",
  measured_dbh_cm: 90,
  marking_type: "peinture",
  hammer_mark: null,
  felled_at: null,
  aac_label: "DEMO-AAC-2026-01",
  custodian_name: "Société Forestière Démo",
  history: [],
  transport: null,
  is_holder: true,
  next_event: "abattu",
  can_receive: false,
  ...over,
});

jest.mock("../src/api/client", () => {
  const actual = jest.requireActual("../src/api/client");
  return {
    parseScannedCode: actual.parseScannedCode,
    getTreeCustody: jest.fn(),
    recordCustodyEvent: jest.fn(async () => ({ id: 1 })),
    attachTreePhoto: jest.fn(async () => undefined),
    setSntbgReference: jest.fn(async () => undefined),
    listTransportDocuments: jest.fn(async () => []),
    actOnTransportDocument: jest.fn(async () => ({ id: 18, status: "receptionne" })),
    listRegistryTrees: jest.fn(async () => []),
    nearbyTrees: jest.fn(async () => [
      { tree_code: "GA-DEMO-004", painted_number: "4", species_scientific_name: "Aucoumea klaineana", measured_dbh_cm: 90, status: "inventorie", aac_label: "AAC 1", distance_m: 8 },
    ]),
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";

import * as client from "../src/api/client";
import CustodyScreen from "../src/screens/CustodyScreen";

const mocked = client as jest.Mocked<typeof client>;
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const pick = async (view: ReturnType<typeof render>, code = "GA-DEMO-004") => {
  await waitFor(() => expect(view.getByTestId(`tree-${code}`)).toBeTruthy());
  fireEvent.press(view.getByTestId(`tree-${code}`));
  await flush();
};
const confirmNumber = (view: ReturnType<typeof render>) => fireEvent.press(view.getByTestId("custody-number-ok"));

describe("CustodyScreen", () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  it("parses plate and slip QR codes", () => {
    expect(client.parseScannedCode(" GA-1 ")).toEqual({ kind: "tree", code: "GA-1" });
    expect(client.parseScannedCode("bordereau_roulage|BDR-AB12|3|7.5")).toEqual({ kind: "slip", code: "BDR-AB12" });
  });

  it("completes the SNTBG reference of a tree already felled", async () => {
    const felled = {
      status: "abattu",
      next_event: null,
      history: [{ event: "abattu", created_at: "2026-10-14T10:00:00Z", note: null, transport_document_id: null, actor: null, latitude: null, longitude: null }],
    };
    mocked.getTreeCustody.mockResolvedValueOnce(tree(felled) as never).mockResolvedValueOnce(tree({ ...felled, sntbg_ref: "SNTBG-9" }) as never);
    const view = render(<CustodyScreen />);
    await pick(view);
    expect(view.getByText("À compléter")).toBeTruthy();
    fireEvent.changeText(view.getByTestId("custody-sntbg-ref"), "SNTBG-9");
    fireEvent.press(view.getByTestId("custody-sntbg-save"));
    await flush();
    expect(mocked.setSntbgReference).toHaveBeenCalledWith("GA-DEMO-004", "SNTBG-9");
    expect(view.queryByTestId("custody-sntbg-missing")).toBeNull();
    expect(view.getByText("SNTBG-9")).toBeTruthy();
  });

  it("records the felling in one tap, without announcing it first", async () => {
    mocked.getTreeCustody
      .mockResolvedValueOnce(tree({ scan_dbh_cm: 88.4 }) as never)
      .mockResolvedValueOnce(
        tree({
          status: "abattu",
          status_label: "Abattu",
          next_event: null,
          history: [{ event: "abattu", created_at: "2026-10-14T10:00:00Z", note: null, transport_document_id: null, actor: "Nzé Obiang", latitude: -0.22, longitude: 11.5 }],
        }) as never,
      );
    const view = render(<CustodyScreen onScan={jest.fn()} />);
    await pick(view);
    expect(view.getByTestId("custody-number")).toHaveTextContent(/L'arbre porte-t-il le n° 4/);
    expect(view.queryByText("Vous pouvez couper cet arbre")).toBeNull();
    confirmNumber(view);
    expect(view.getByText("Vous pouvez couper cet arbre")).toBeTruthy();
    expect(view.getByTestId("custody-scan-done")).toHaveTextContent(/88,4 cm/);
    expect(view.queryByTestId("custody-no-scan")).toBeNull();
    expect(view.queryByTestId("custody-scan-tree")).toBeNull();
    fireEvent.changeText(view.getByTestId("custody-sntbg-ref"), " SNTBG-77 ");
    expect(view.getByTestId("custody-record")).toHaveTextContent("Arbre coupé");
    fireEvent.press(view.getByTestId("custody-record"));
    await flush();
    expect(mocked.recordCustodyEvent).toHaveBeenCalledTimes(1);
    expect(mocked.recordCustodyEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ tree_code: "GA-DEMO-004", event: "abattu", sntbg_ref: "SNTBG-77", latitude: -0.22, longitude: 11.5, client_key: expect.any(String), happened_at: expect.any(String) }),
    );
    expect(view.getByTestId("custody-info")).toHaveTextContent(/Position GPS jointe/);
    expect(view.getByTestId("custody-no-action")).toHaveTextContent(/bordereau/);
  });

  it("warns when no scan measured the tree, offers the scan and never blocks", async () => {
    mocked.getTreeCustody.mockResolvedValue(tree({ scan_dbh_cm: null }) as never);
    const onScan = jest.fn();
    const view = render(<CustodyScreen onScan={onScan} />);
    await pick(view);
    confirmNumber(view);
    expect(view.getByTestId("custody-no-scan")).toHaveTextContent(/pas obligatoire.*le Ministère le verra/);
    fireEvent.press(view.getByTestId("custody-scan-tree"));
    expect(onScan).toHaveBeenCalledWith({ code: "GA-DEMO-004", label: "n° 4" });
    fireEvent.press(view.getByTestId("custody-record"));
    await flush();
    expect(mocked.recordCustodyEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "abattu" }));
  });

  it("comes back to the scanned tree, and counts a scan still on the phone", async () => {
    await AsyncStorage.setItem(
      "forestry:queue",
      JSON.stringify([{ kind: "v1", id: "s", scan_id: "s", created_at: "2026-12-27T09:00:00Z", latitude: 0, longitude: 0, measurements: { treeCode: "GA-DEMO-004", edgeLeft: 0.3, edgeRight: 0.6 }, shots: [] }]),
    );
    mocked.getTreeCustody.mockResolvedValue(tree({ scan_dbh_cm: null }) as never);
    const view = render(<CustodyScreen onScan={jest.fn()} initialCode="GA-DEMO-004" />);
    await flush();
    await flush();
    expect(view.queryByTestId("custody-number")).toBeNull();
    expect(view.getByTestId("custody-scan-waiting")).toBeTruthy();
    expect(view.queryByTestId("custody-no-scan")).toBeNull();
    expect(view.queryByTestId("custody-scan-tree")).toBeNull();
  });

  const withPhoto = async (view: ReturnType<typeof render>) => {
    confirmNumber(view);
    fireEvent.press(view.getByTestId("custody-photo-add"));
    await flush();
    fireEvent.press(view.getByTestId("live-photo-take"));
    await flush();
    await flush();
  };

  it("records an optional photo of the tree before the cut", async () => {
    mocked.getTreeCustody.mockResolvedValue(tree() as never);
    mocked.recordCustodyEvent.mockResolvedValue({ id: 41 } as never);
    const view = render(<CustodyScreen />);
    await pick(view);
    await withPhoto(view);
    await flush();
    expect(mocked.attachTreePhoto).toHaveBeenCalledWith(41, "file:///cache/arbre.jpg");
    expect(view.getByTestId("custody-info")).toHaveTextContent(/Photo jointe/);
    expect(mocked.recordCustodyEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "avant_coupe", latitude: -0.22, longitude: 11.5 }));
    expect(view.getByTestId("custody-record")).toBeTruthy();
  });

  it("keeps the photo when only the photo could not be sent, and sends it later", async () => {
    mocked.getTreeCustody.mockResolvedValue(tree() as never);
    mocked.recordCustodyEvent.mockResolvedValue({ id: 41 } as never);
    mocked.attachTreePhoto.mockRejectedValueOnce(new TypeError("Network request failed"));
    const view = render(<CustodyScreen />);
    await pick(view);
    await withPhoto(view);
    await flush();
    await flush();
    expect(view.getByTestId("custody-info")).toHaveTextContent(/Enregistré.*Photo gardée sur le téléphone/);
    expect(view.getByTestId("custody-waiting")).toBeTruthy();
    const key = mocked.recordCustodyEvent.mock.calls[0][0].client_key;
    fireEvent.press(view.getByTestId("custody-send"));
    await flush();
    await flush();
    expect(mocked.recordCustodyEvent.mock.calls.at(-1)?.[0].client_key).toBe(key);
    expect(mocked.attachTreePhoto).toHaveBeenLastCalledWith(41, expect.stringMatching(/^file:\/\/\/doc\/outbox\//));
    await waitFor(() => expect(view.queryByTestId("custody-waiting")).toBeNull());
  });

  it("tells when the photo is refused, without losing the record", async () => {
    mocked.getTreeCustody.mockResolvedValue(tree() as never);
    mocked.recordCustodyEvent.mockResolvedValue({ id: 41 } as never);
    mocked.attachTreePhoto.mockRejectedValueOnce(new Error("Photo refusée : JPEG attendu"));
    const view = render(<CustodyScreen />);
    await pick(view);
    await withPhoto(view);
    await flush();
    await flush();
    expect(view.getByTestId("custody-info")).toHaveTextContent("Enregistré. Position GPS jointe.");
    expect(view.getByTestId("custody-refused-GA-DEMO-004")).toHaveTextContent(/Photo refusée/);
  });

  it("asks to measure again when the scan is under the minimum, without blocking", async () => {
    mocked.getTreeCustody.mockResolvedValueOnce(tree({ felling_warning: "Le dernier scan donne 71,0 cm" }) as never);
    const view = render(<CustodyScreen />);
    await pick(view);
    confirmNumber(view);
    expect(view.getByText("Diamètre à vérifier avant de couper")).toBeTruthy();
    expect(view.queryByText("Vous pouvez couper cet arbre")).toBeNull();
    expect(view.getByTestId("custody-warning")).toHaveTextContent(/71,0 cm.*Mesurez le tronc au ruban/);
    expect(view.getByTestId("custody-record")).toBeTruthy();
  });

  it("tells the agent not to cut, with the reason", async () => {
    mocked.getTreeCustody.mockResolvedValueOnce(tree({ felling_refusal: "Arbre à préserver (art. 122)" }) as never);
    const view = render(<CustodyScreen />);
    await pick(view);
    confirmNumber(view);
    expect(view.getByTestId("custody-cannot-cut")).toHaveTextContent(/Ne coupez pas cet arbre.*art\. 122/);
    expect(view.queryByTestId("custody-record")).toBeNull();
  });

  it("lets the agent cut a tree lodged in another under the minimum (art. 125)", async () => {
    mocked.getTreeCustody.mockResolvedValue(tree({ felling_refusal: "Diamètre de 60,0 cm (art. 124)", lodged_allowed: true }) as never);
    const view = render(<CustodyScreen />);
    await pick(view);
    confirmNumber(view);
    fireEvent.press(view.getByTestId("custody-lodged"));
    expect(view.getByTestId("custody-lodged-noted")).toHaveTextContent(/art\. 125/);
    fireEvent.press(view.getByTestId("custody-record"));
    await flush();
    expect(mocked.recordCustodyEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "abattu", lodged: true }));
  });

  it("lets the destination receive the slip carrying the log", async () => {
    mocked.getTreeCustody.mockResolvedValue(
      tree({
        status: "transporte",
        status_label: "En transport",
        is_holder: false,
        next_event: null,
        can_receive: true,
        transport: { id: 18, reference: "BDR-AUDIT", doc_type: "bordereau_roulage", status: "emis", destination_name: "Scierie Demo", to_label: null },
      }) as never,
    );
    const view = render(<CustodyScreen />);
    await pick(view);
    expect(view.getByTestId("custody-transport")).toHaveTextContent(/BDR-AUDIT vers Scierie Demo/);
    fireEvent.press(view.getByTestId("custody-receive"));
    await flush();
    expect(mocked.actOnTransportDocument).toHaveBeenCalledWith(18, "receptionne");
  });

  it("shows server refusals and unknown codes", async () => {
    mocked.getTreeCustody.mockRejectedValueOnce(new Error("Tree 404"));
    const view = render(<CustodyScreen />);
    mocked.nearbyTrees.mockResolvedValue([]);
    fireEvent.changeText(view.getByTestId("tree-number"), "NOPE");
    fireEvent(view.getByTestId("tree-number"), "submitEditing");
    await flush();
    expect(view.getByTestId("custody-error")).toHaveTextContent("Aucun arbre ni bordereau trouvé.");
    mocked.nearbyTrees.mockResolvedValue([{ tree_code: "GA-DEMO-004", painted_number: "4", species_scientific_name: null, measured_dbh_cm: null, status: "inventorie", aac_label: null, distance_m: null }]);
    fireEvent.changeText(view.getByTestId("tree-number"), "4");

    mocked.getTreeCustody.mockResolvedValueOnce(tree() as never);
    mocked.recordCustodyEvent.mockRejectedValueOnce(new Error("Abattage refusé : art. 14"));
    await pick(view);
    confirmNumber(view);
    fireEvent.press(view.getByTestId("custody-record"));
    await flush();
    expect(view.getByTestId("custody-error")).toHaveTextContent("Abattage refusé : art. 14");
  });

  it("goes back to the list when the number on the trunk is another one", async () => {
    mocked.nearbyTrees.mockResolvedValue([{ tree_code: "GA-DEMO-004", painted_number: "4", species_scientific_name: null, measured_dbh_cm: null, status: "inventorie", aac_label: null, distance_m: 8 }]);
    mocked.getTreeCustody.mockResolvedValue(tree() as never);
    const view = render(<CustodyScreen />);
    await waitFor(() => expect(view.getByTestId("tree-GA-DEMO-004")).toHaveTextContent(/n° 4.*8 m/));
    await pick(view);
    fireEvent.press(view.getByTestId("custody-number-no"));
    expect(view.queryByTestId("custody-tree")).toBeNull();
    expect(view.getByTestId("tree-picker")).toBeTruthy();
    expect(mocked.recordCustodyEvent).not.toHaveBeenCalled();
  });

  it("works without network: verdict from the saved list, record sent later once, refusal shown", async () => {
    const noNetwork = new TypeError("Network request failed");
    mocked.listRegistryTrees.mockImplementation(async (status) =>
      status === "inventorie" ? ([{ id: 2, tree_code: "GA-OFF-1", painted_number: "77", marking_type: "peinture", species_scientific_name: null, measured_dbh_cm: 90, status: "inventorie", permit_number: null, aac_label: null, latitude: -0.2201, longitude: 11.5, created_at: "2026-10-01" }] as never) : [],
    );
    mocked.getTreeCustody.mockRejectedValue(noNetwork);
    mocked.nearbyTrees.mockRejectedValue(noNetwork);
    mocked.recordCustodyEvent.mockRejectedValue(noNetwork);
    const view = render(<CustodyScreen />);
    await flush();
    fireEvent.changeText(view.getByTestId("tree-number"), "77");
    await waitFor(() => expect(view.getByTestId("tree-GA-OFF-1")).toHaveTextContent(/n° 77.*11 m/));
    await pick(view, "GA-OFF-1");
    confirmNumber(view);
    expect(view.getByTestId("custody-offline")).toBeTruthy();
    fireEvent.press(view.getByTestId("custody-record"));
    await flush();
    await flush();
    expect(view.getByTestId("custody-waiting")).toHaveTextContent(/1 enregistrement en attente/);
    expect(view.getByTestId("custody-tree")).toHaveTextContent(/Abattu/);
    mocked.recordCustodyEvent.mockReset();
    mocked.recordCustodyEvent.mockRejectedValue(new Error("AAC fermée"));
    fireEvent.press(view.getByTestId("custody-send"));
    await flush();
    await flush();
    expect(mocked.recordCustodyEvent).toHaveBeenCalledTimes(1);
    expect(view.getByTestId("custody-refused-GA-OFF-1")).toHaveTextContent(/AAC fermée/);
  });
});
