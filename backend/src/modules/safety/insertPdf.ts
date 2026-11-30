import PDFDocument from "pdfkit";
import { resolvePdfFonts } from "../pdf/fonts";
import { manufacturerLine, productWarnings, type SafetyCompany, type SafetyProduct } from "./warnings";

/**
 * Beilegzettel fürs Paket (A5): Herstellerangaben, je Produkt die Kennzeichnung (Artikelnummer) und die Warnhinweise.
 * Ergänzt die Angaben auf dem Teil selbst bzw. ersetzt sie bei sehr kleinen Teilen.
 */
export function renderSafetyInsertPdf(input: { company: SafetyCompany; reference: string; products: SafetyProduct[]; /** eigener Text aus den Einstellungen, steht auf jedem Zettel */ extraText?: string | null }): Promise<Buffer> {
  const fonts = resolvePdfFonts();
  const doc = new PDFDocument({ size: "A5", margin: 36, font: fonts.regular, info: { Title: `Produktinformationen ${input.reference}`, Author: input.company.name } });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const regular = () => doc.font(fonts.regular);
  const bold = () => doc.font(fonts.bold);

  bold().fontSize(13).fillColor("#111827").text("Produktinformationen und Sicherheitshinweise", left, doc.y, { width });
  regular().fontSize(8.5).fillColor("#6b7280").text(`zu ${input.reference} · bitte aufbewahren`, left, doc.y + 2, { width });
  doc.moveDown(0.9);

  // Hersteller
  const boxTop = doc.y;
  const manu = manufacturerLine(input.company);
  const manuH = doc.heightOfString(manu, { width: width - 20 }) + 30;
  doc.roundedRect(left, boxTop, width, manuH, 8).fillColor("#f1f5f9").fill();
  bold().fontSize(8).fillColor("#64748b").text("HERSTELLER", left + 10, boxTop + 8, { width: width - 20 });
  regular().fontSize(9.5).fillColor("#111827").text(manu, left + 10, doc.y + 2, { width: width - 20 });
  doc.y = boxTop + manuH + 12;

  for (const p of input.products) {
    const warnings = productWarnings(p);
    const need = 40 + warnings.reduce((h, w) => h + doc.heightOfString(`• ${w}`, { width: width - 10 }) + 3, 0);
    if (doc.y + need > bottom()) doc.addPage();
    bold().fontSize(10.5).fillColor("#111827").text(p.name, left, doc.y, { width });
    regular().fontSize(8.5).fillColor("#6b7280").text(p.sku?.trim() ? `Artikel-/Modellnummer: ${p.sku.trim()}` : "Artikel-/Modellnummer: siehe Produkt", left, doc.y + 1, { width });
    doc.moveDown(0.3);
    if (warnings.length === 0) {
      regular().fontSize(9).fillColor("#374151").text("Keine besonderen Warnhinweise.", left, doc.y, { width });
    }
    for (const w of warnings) {
      regular().fontSize(9).fillColor("#374151").text(`• ${w}`, left + 4, doc.y + 1, { width: width - 10 });
    }
    doc.moveDown(0.5);
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.5).strokeColor("#e2e8f0").stroke();
    doc.moveDown(0.6);
  }

  const extra = input.extraText?.trim();
  if (extra) {
    if (doc.y + doc.heightOfString(extra, { width }) + 16 > bottom()) doc.addPage();
    regular().fontSize(9).fillColor("#374151").text(extra, left, doc.y, { width, lineGap: 1 });
    doc.moveDown(0.8);
  }
  if (doc.y + 30 > bottom()) doc.addPage();
  regular().fontSize(7.5).fillColor("#94a3b8").text("Bei Fragen zur Produktsicherheit erreichen Sie uns unter der oben genannten Adresse.", left, doc.y, { width });
  doc.end();
  return done;
}
