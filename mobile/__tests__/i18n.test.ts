import { fr } from "../src/i18n/fr";

describe("i18n (fr)", () => {
  it("exposes a label for every role", () => {
    expect(Object.keys(fr.roles).sort()).toEqual([
      "admin",
      "company",
      "operator",
    ]);
    expect(fr.roles.company).toBe("Entreprise");
  });

  it("formats dynamic strings", () => {
    expect(fr.company.biomass(125)).toBe("125 kg");
  });

  it("maps residue statuses to labels", () => {
    expect(fr.company.status.available).toBe("Disponible");
    expect(fr.company.status.allocated).toBe("Alloué");
    expect(fr.company.status.collected).toBe("Collecté");
  });
});
