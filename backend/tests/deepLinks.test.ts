import { describe, expect, it } from "vitest";
import { buildTodo, type TodoInput } from "../src/modules/todo/build";
import { defaultNotificationLink } from "../src/modules/notifications/service";

const now = new Date("2026-11-29T10:00:00Z");
const base: TodoInput = { now, overdueInvoices: [], openQuotes: [], orders: [], oldDrafts: 0, lowStock: [], maintenanceDue: [], lowProducts: [], unmatchedPayments: 0, unassignedJobs: [] };

describe("Direkte Links zu Drucker und Druckverlauf", () => {
  it("Druckermeldungen öffnen den Drucker mit Druckverlauf", () => {
    expect(defaultNotificationLink("PRINT_FINISHED", "p1")).toBe("/catalog?tab=printers&printer=p1&history=1");
    expect(defaultNotificationLink("PRINT_FAILED", "p1")).toBe("/catalog?tab=printers&printer=p1&history=1");
    expect(defaultNotificationLink("MAINTENANCE_DUE", "p1")).toBe("/catalog?tab=printers&printer=p1");
    expect(defaultNotificationLink("LOW_STOCK", null)).toBe("/catalog?tab=materials&reorder=1");
    expect(defaultNotificationLink("ORDER_ASSIGNED", null)).toBeNull();
  });

  it("Drucke ohne Auftrag führen direkt zum Druck im Verlauf", () => {
    const items = buildTodo({ ...base, unassignedJobs: [{ id: "j1", name: "Xyz", printerName: "P1S", printerId: "p1" }] });
    expect(items.find((x) => x.kind === "unassigned-prints")?.link).toBe("/catalog?tab=printers&printer=p1&history=1&job=j1");
  });

  it("Wartung führt zum Drucker", () => {
    const items = buildTodo({ ...base, maintenanceDue: [{ label: "P1S · Düse", printerId: "p1" }] });
    expect(items.find((x) => x.kind === "maintenance")?.link).toBe("/catalog?tab=printers&printer=p1");
  });

  it("Knappes Produkt führt direkt zum Produkt", () => {
    const items = buildTodo({ ...base, lowProducts: [{ id: "pr1", name: "Halter", stock: 1, min: 5, unit: "Stk." }] });
    expect(items.find((x) => x.kind === "low-product-stock")?.link).toBe("/catalog?tab=products&product=pr1");
  });
});
