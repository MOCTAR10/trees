import { previewFraction } from "../src/utils/scanFlow";

describe("scanFlow helpers", () => {
  it("maps photo fractions to a narrower cover preview", () => {
    expect(previewFraction(0.35, 300, 400)).toBeCloseTo(0.35);
    expect(previewFraction(0.5, 300, 600)).toBeCloseTo(0.5);
    expect(previewFraction(0.35, 300, 600)).toBeCloseTo(0.275);
  });
});
