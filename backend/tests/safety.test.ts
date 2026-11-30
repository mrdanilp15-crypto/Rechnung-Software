import { describe, expect, it } from "vitest";
import { documentSafetyText, listingText, manufacturerLine, matchItemProducts, missingManufacturerInfo, productWarnings } from "../src/modules/safety/warnings";

const company = { name: "HegePrint", street: "Hauptstr. 1", postalCode: "87700", city: "Memmingen", country: "DE", email: "info@example.com", website: null };
const box = { id: "p1", name: "Gridfinity Box", sku: "GF-2x1x6", safetyWarnings: ["MAGNETS", "NO_FOOD"], safetyNote: "Nur für trockene Räume." };
const halter = { id: "p2", name: "Halter", sku: null, safetyWarnings: [], safetyNote: null };

describe("Produktsicherheit (GPSR)", () => {
  it("Herstellerangabe mit Name, Anschrift und elektronischer Adresse", () => {
    expect(manufacturerLine(company)).toBe("HegePrint · Hauptstr. 1, 87700 Memmingen · info@example.com");
    expect(missingManufacturerInfo(company)).toEqual([]);
    expect(missingManufacturerInfo({ name: "X" })).toEqual(["Anschrift", "E-Mail oder Website"]);
  });

  it("Warnhinweise in fester Reihenfolge plus eigener Zusatz", () => {
    const w = productWarnings(box);
    expect(w[0]).toMatch(/Lebensmittel/);
    expect(w[1]).toMatch(/Magnete/);
    expect(w[2]).toBe("Nur für trockene Räume.");
  });

  it("erkennt Produkte über ID oder Namensanfang, jedes nur einmal", () => {
    const items = [
      { description: "Gridfinity Box - blau", productId: null },
      { description: "Halterung Wand" }, // "Halter" ist hier kein eigenes Wort -> kein Treffer
      { description: "Sonstiges", productId: "p1" },
    ];
    expect(matchItemProducts(items, [halter, box]).map((p) => p.id)).toEqual(["p1"]);
    expect(matchItemProducts([{ description: "Halter (schwarz)" }], [halter, box]).map((p) => p.id)).toEqual(["p2"]);
  });

  it("Beleg-Block nur, wenn ein Produkt Warnhinweise hat", () => {
    expect(documentSafetyText(company, [halter])).toBeNull();
    const t = documentSafetyText(company, [box, halter])!;
    expect(t).toContain("Hersteller: HegePrint");
    expect(t).toContain("Gridfinity Box (Art.-Nr. GF-2x1x6):");
    expect(t).not.toContain("Halter");
  });

  it("Anzeigentext enthält Hersteller, Modellnummer und Hinweise", () => {
    const t = listingText(company, box);
    expect(t).toContain("Artikel-/Modellnummer: GF-2x1x6");
    expect(t).toContain("- Enthält Magnete");
  });
});
