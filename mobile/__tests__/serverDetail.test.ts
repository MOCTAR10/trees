import { serverDetail } from "../src/utils/serverDetail";

it("reads the reason of a refusal, else the fallback", () => {
  expect(serverDetail(new Error('AAC 409: {"detail":"Permis à vérifier"}'), "Non")).toBe("Permis à vérifier");
  expect(serverDetail(new Error("AAC 500: oops"), "Non")).toBe("Non");
  expect(serverDetail(new Error('AAC 422: {"detail":[{"msg":"x"}]}'), "Non")).toBe("Non");
});
