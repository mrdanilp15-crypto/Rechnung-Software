import { Router } from "express";
import { prisma } from "../../db/prisma";
import { requireAuth } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { renderSafetyInsertPdf } from "./insertPdf";
import { documentSafetyText, listingText, matchItemProducts, missingManufacturerInfo, type SafetyCompany } from "./warnings";

/** Produkte der Firma mit allem, was für die Sicherheitsangaben gebraucht wird */
async function companyProducts(companyId: string) {
  return prisma.product.findMany({ where: { companyId }, select: { id: true, name: true, sku: true, safetyWarnings: true, safetyNote: true } });
}

/** Block "Produktsicherheit" für das PDF eines Lieferscheins oder einer Rechnung (null = kein Produkt mit Warnhinweisen). */
export async function safetyTextForItems(company: SafetyCompany & { id: string }, items: { description: string; productId?: string | null }[]): Promise<string | null> {
  try {
    return documentSafetyText(company, matchItemProducts(items, await companyProducts(company.id)));
  } catch {
    return null; // der Beleg soll an den Sicherheitsangaben nie scheitern
  }
}

export const safetyRouter = Router();
safetyRouter.use(requireAuth);

const KINDS = {
  order: { label: "Auftrag" },
  "delivery-note": { label: "Lieferschein" },
  invoice: { label: "Rechnung" },
} as const;

/** Positionen und Belegnummer zu einem Beleg der eigenen Firma */
async function loadDoc(companyId: string, kind: keyof typeof KINDS, id: string): Promise<{ number: string; items: { description: string; productId?: string | null }[] } | null> {
  if (kind === "order") {
    const o = await prisma.orderConfirmation.findFirst({ where: { id, companyId }, include: { items: { orderBy: { position: "asc" } } } });
    return o && { number: o.confirmationNumber, items: o.items };
  }
  if (kind === "delivery-note") {
    const n = await prisma.deliveryNote.findFirst({ where: { id, companyId }, include: { items: { orderBy: { position: "asc" } } } });
    return n && { number: n.noteNumber, items: n.items };
  }
  const i = await prisma.invoice.findFirst({ where: { id, companyId }, include: { items: { orderBy: { position: "asc" } } } });
  return i && { number: i.invoiceNumber ?? "Entwurf", items: i.items };
}

// Beilegzettel fürs Paket: Hersteller, Artikelnummer und Warnhinweise jedes Produkts im Beleg
safetyRouter.get("/insert/:kind/:id", async (req, res) => {
  const kind = req.params.kind as keyof typeof KINDS;
  if (!(kind in KINDS)) throw new HttpError(404, "Unbekannte Belegart");
  const companyId = req.auth!.companyId;
  const [company, docRow, products] = await Promise.all([prisma.company.findUniqueOrThrow({ where: { id: companyId } }), loadDoc(companyId, kind, req.params.id), companyProducts(companyId)]);
  if (!docRow) throw new HttpError(404, `${KINDS[kind].label} nicht gefunden`);
  const matched = matchItemProducts(docRow.items, products);
  if (matched.length === 0) throw new HttpError(400, "In diesem Beleg ist kein Produkt aus deinem Katalog erkannt worden. Der Beilegzettel listet nur Produkte aus dem Katalog (Positionstext beginnt mit dem Produktnamen).");
  const pdf = await renderSafetyInsertPdf({ company, reference: `${KINDS[kind].label} ${docRow.number}`, products: matched, extraText: company.safetyInsertText });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="beilegzettel-${docRow.number}.pdf"`);
  res.send(pdf);
});

// Kopierbarer Text für Online-Anzeigen
safetyRouter.get("/listing/:productId", async (req, res) => {
  const companyId = req.auth!.companyId;
  const [company, product] = await Promise.all([
    prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
    prisma.product.findFirst({ where: { id: req.params.productId, companyId }, select: { id: true, name: true, sku: true, safetyWarnings: true, safetyNote: true } }),
  ]);
  if (!product) throw new HttpError(404, "Produkt nicht gefunden");
  res.json({ text: listingText(company, product), missing: missingManufacturerInfo(company), missingSku: !product.sku?.trim() });
});
