import { describe, expect, it } from "vitest";
import {
  selectableTransportTypes,
  calculateDomesticPerDiemCents,
  calculatePublicTransportPayoutCents,
  calculatePublicTransportYearBreakdown,
  calculatePerDiemDifferentialCents,
  calculateTaxablePublicTransportSubsidyCents,
  calculateTaxPerDiemCents,
  calculateTransportDifferentialCents,
  calculateTripDifferentialCents,
  calculateTripDurationMinutes,
  calculateTripTotalCents,
  calculateTripTravelCostCents,
  remainingTransportSubsidyYearLimitCents,
  summarizeTripsByYear
} from "./calculations";
import type { TravelExpensePayment, Trip } from "../../db/schema";

const baseTrip: Trip = {
  id: "trip-1",
  date: "2026-05-06",
  startTime: "08:00",
  endTime: "11:30",
  durationMinutes: 210,
  reason: "Termin",
  origin: "Wien",
  destination: "Linz",
  transportType: "kilometergeld",
  oneWayKilometers: 10,
  perDiemCents: 1200,
  otherCostsCents: 500,
  otherCostsDescription: "",
  employerReimbursedCosts: true,
  ticketPriceCents: 0,
  taxableTransportSubsidyCents: 0,
  transportSubsidyTaxCents: 0,
  note: "",
  done: false,
  createdAt: "2026-05-06T08:00:00.000Z",
  updatedAt: "2026-05-06T08:00:00.000Z"
};

const basePayment: TravelExpensePayment = {
  id: "payment-1",
  year: 2026,
  date: "2026-05-10",
  amountCents: 1000,
  note: "",
  createdAt: "2026-05-10T08:00:00.000Z",
  updatedAt: "2026-05-10T08:00:00.000Z"
};

describe("expense calculations", () => {
  it("calculates trip duration from clock times", () => {
    expect(calculateTripDurationMinutes("08:00", "11:30")).toBe(210);
    expect(calculateTripDurationMinutes("11:30", "08:00")).toBe(0);
  });

  it("calculates kilometer allowance as round trip", () => {
    expect(calculateTripTravelCostCents(baseTrip)).toBe(1000);
  });

  it("calculates standard transport subsidy as round trip", () => {
    expect(calculateTripTravelCostCents({ ...baseTrip, transportType: "befoerderungszuschuss", oneWayKilometers: 10 })).toBe(520);
    expect(calculateTripTravelCostCents({ ...baseTrip, transportType: "befoerderungszuschuss", oneWayKilometers: 400 })).toBe(10500);
  });

  it("calculates public transport subsidy as round trip", () => {
    expect(calculateTripTravelCostCents({ ...baseTrip, transportType: "oeffi-zuschuss", oneWayKilometers: 100 })).toBe(7000);
    expect(calculateTripTravelCostCents({ ...baseTrip, transportType: "oeffi-zuschuss", oneWayKilometers: 1000 })).toBe(21800);
  });

  it("calculates domestic per diem from duration", () => {
    expect(calculateDomesticPerDiemCents(300)).toBe(0);
    expect(calculateDomesticPerDiemCents(301)).toBe(1000);
    expect(calculateDomesticPerDiemCents(480)).toBe(1000);
    expect(calculateDomesticPerDiemCents(481)).toBe(2000);
    expect(calculateDomesticPerDiemCents(720)).toBe(2000);
    expect(calculateDomesticPerDiemCents(721)).toBe(3000);
  });

  it("calculates tax per diem and per diem differential", () => {
    expect(calculateTaxPerDiemCents(0)).toBe(0);
    expect(calculateTaxPerDiemCents(180)).toBe(0);
    expect(calculateTaxPerDiemCents(181)).toBe(1000);
    expect(calculateTaxPerDiemCents(240)).toBe(1000);
    expect(calculateTaxPerDiemCents(241)).toBe(1250);
    expect(calculateTaxPerDiemCents(301)).toBe(1500);
    expect(calculateTaxPerDiemCents(660)).toBe(2750);
    expect(calculateTaxPerDiemCents(661)).toBe(3000);
    expect(calculateTaxPerDiemCents(721)).toBe(3000);
    expect(calculateTaxPerDiemCents(24 * 60)).toBe(3000);
    expect(calculatePerDiemDifferentialCents(180, 1000)).toBe(0);
    expect(calculatePerDiemDifferentialCents(181, 750)).toBe(250);
    expect(calculatePerDiemDifferentialCents(301, 1000)).toBe(500);
    expect(calculatePerDiemDifferentialCents(721, 3000)).toBe(0);
  });

  it("calculates transport differential against fictional kilometer allowance", () => {
    expect(calculateTransportDifferentialCents({ ...baseTrip, transportType: "befoerderungszuschuss", oneWayKilometers: 10 })).toBe(480);
    expect(calculateTransportDifferentialCents({ ...baseTrip, transportType: "kilometergeld", oneWayKilometers: 10 })).toBe(0);
  });

  it("uses ticket price as tax-free amount for public transport advertising costs", () => {
    const normal = { ...baseTrip, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 60, ticketPriceCents: 500 };
    expect(calculateTripTravelCostCents(normal)).toBe(5400);
    expect(calculatePublicTransportPayoutCents(normal)).toBe(5400);
    expect(calculateTaxablePublicTransportSubsidyCents(normal)).toBe(4400);
    expect(calculateTransportDifferentialCents(normal)).toBe(5000);

    const ticketAboveSubsidy = { ...normal, ticketPriceCents: 5500 };
    expect(calculatePublicTransportPayoutCents(ticketAboveSubsidy)).toBe(11000);
    expect(calculateTaxablePublicTransportSubsidyCents(ticketAboveSubsidy)).toBe(0);
    expect(calculateTransportDifferentialCents(ticketAboveSubsidy)).toBe(0);
  });

  it("does not add taxable public transport subsidy to the differential", () => {
    const trip = { ...baseTrip, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 60, durationMinutes: 301, perDiemCents: 1000, ticketPriceCents: 500 };
    expect(calculateTaxablePublicTransportSubsidyCents(trip)).toBe(4400);
    expect(calculateTripDifferentialCents(trip)).toBe(5500);
  });

  it("calculates taxable public transport subsidy from ticket price without going below zero", () => {
    expect(calculateTaxablePublicTransportSubsidyCents({ ...baseTrip, transportType: "oeffi-zuschuss", oneWayKilometers: 100, ticketPriceCents: 3000 })).toBe(1000);
    expect(calculateTaxablePublicTransportSubsidyCents({ ...baseTrip, transportType: "oeffi-zuschuss", oneWayKilometers: 100, ticketPriceCents: 8000 })).toBe(0);
    expect(calculateTaxablePublicTransportSubsidyCents({ ...baseTrip, transportType: "befoerderungszuschuss", oneWayKilometers: 100, ticketPriceCents: 3000 })).toBe(0);
  });

  it("keeps the taxable public transport subsidy formula independent from the yearly limit", () => {
    const trip = { ...baseTrip, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 52, ticketPriceCents: 1140 };

    expect(calculateTripTravelCostCents(trip)).toBe(5080);
    expect(calculateTaxablePublicTransportSubsidyCents(trip)).toBe(2800);
  });

  it("treats public transport ticket price as one direction for tax-free round trip costs", () => {
    const trip = { ...baseTrip, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 50, ticketPriceCents: 1500 };

    expect(calculateTripTravelCostCents(trip)).toBe(5000);
    expect(calculatePublicTransportPayoutCents(trip)).toBe(5000);
    expect(calculateTaxablePublicTransportSubsidyCents(trip)).toBe(2000);
  });

  it("keeps old trip objects without ticket price calculable", () => {
    const oldTrip = { ...baseTrip, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 100 };
    delete oldTrip.ticketPriceCents;
    expect(calculateTaxablePublicTransportSubsidyCents(oldTrip)).toBe(7000);
    expect(calculateTripTotalCents(oldTrip)).toBe(8700);
  });

  it("keeps old trip objects without reimbursement flag behaving like reimbursed trips", () => {
    const oldTrip = { ...baseTrip };
    delete (oldTrip as Partial<Trip>).employerReimbursedCosts;
    expect(calculateTripTotalCents(oldTrip)).toBe(2700);
    expect(calculateTripDifferentialCents(oldTrip)).toBe(0);
  });

  it("adds travel cost, per diem and other costs", () => {
    expect(calculateTripTotalCents(baseTrip)).toBe(2700);
  });

  it("adds per diem and transport differential", () => {
    const trip = { ...baseTrip, transportType: "befoerderungszuschuss" as const, oneWayKilometers: 10, durationMinutes: 301, perDiemCents: 1000 };
    expect(calculateTripDifferentialCents(trip)).toBe(980);
  });

  it("sets employer total to zero and uses fictional kilometer allowance when costs are not reimbursed", () => {
    const trip = { ...baseTrip, employerReimbursedCosts: false, transportType: "kilometergeld" as const, oneWayKilometers: 25, durationMinutes: 0, perDiemCents: 0, otherCostsCents: 0 };
    expect(calculateTripTravelCostCents(trip)).toBe(0);
    expect(calculateTripTotalCents(trip)).toBe(0);
    expect(calculateTransportDifferentialCents(trip)).toBe(2500);
    expect(calculateTripDifferentialCents(trip)).toBe(2500);
  });

  it("uses tax per diem as advertising costs when per diem is not reimbursed", () => {
    const trip = { ...baseTrip, employerReimbursedCosts: false, durationMinutes: 301, perDiemCents: 1000, otherCostsCents: 0, oneWayKilometers: 0 };
    expect(calculateTaxPerDiemCents(trip.durationMinutes)).toBe(1500);
    expect(calculatePerDiemDifferentialCents(trip.durationMinutes, trip.perDiemCents, trip.employerReimbursedCosts)).toBe(1500);
    expect(calculateTripDifferentialCents(trip)).toBe(1500);
  });

  it("adds other costs to advertising costs when costs are not reimbursed", () => {
    const trip = { ...baseTrip, employerReimbursedCosts: false, durationMinutes: 0, perDiemCents: 0, oneWayKilometers: 0, otherCostsCents: 850 };
    expect(calculateTripTotalCents(trip)).toBe(0);
    expect(calculateTripDifferentialCents(trip)).toBe(850);
  });

  it("keeps public transport subsidy and taxable subsidy at zero when costs are not reimbursed", () => {
    const trip = { ...baseTrip, employerReimbursedCosts: false, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 60, durationMinutes: 0, ticketPriceCents: 500, perDiemCents: 0, otherCostsCents: 0 };
    expect(calculateTripTravelCostCents(trip)).toBe(0);
    expect(calculatePublicTransportPayoutCents(trip)).toBe(0);
    expect(calculateTaxablePublicTransportSubsidyCents(trip)).toBe(0);
    expect(calculateTransportDifferentialCents(trip)).toBe(6000);
    expect(calculateTripDifferentialCents(trip)).toBe(6000);
  });

  it("summarizes trips by calendar year", () => {
    const summary = summarizeTripsByYear([{ ...baseTrip, done: true, transportType: "befoerderungszuschuss", durationMinutes: 301, perDiemCents: 1000 }, { ...baseTrip, id: "trip-2", date: "2025-12-31" }], 2026);
    expect(summary.count).toBe(1);
    expect(summary.doneCount).toBe(1);
    expect(summary.durationMinutes).toBe(301);
    expect(summary.kilometers).toBe(20);
    expect(summary.totalCents).toBe(2020);
    expect(summary.transportSubsidyCents).toBe(0);
    expect(summary.perDiemDifferentialCents).toBe(500);
    expect(summary.transportDifferentialCents).toBe(480);
    expect(summary.otherCostsDifferentialCents).toBe(0);
    expect(summary.differentialCents).toBe(980);
    expect(summary.openCount).toBe(0);
    expect(summary.openTotalCents).toBe(0);
    expect(summary.openTransportDifferentialCents).toBe(0);
    expect(summary.openOtherCostsDifferentialCents).toBe(0);
    expect(remainingTransportSubsidyYearLimitCents(summary.transportSubsidyCents)).toBe(0);
  });

  it("reconciles payments against done trips", () => {
    const doneTrip = { ...baseTrip, id: "done", done: true };
    const openTrip = { ...baseTrip, id: "open" };
    const doneTotal = calculateTripTotalCents(doneTrip);
    const withPaid = (amountCents: number) => summarizeTripsByYear([doneTrip, openTrip], 2026, [{ ...basePayment, amountCents }]);

    expect(withPaid(doneTotal).payoutReconciliationCents).toBe(0);
    expect(withPaid(doneTotal - 300).payoutReconciliationCents).toBe(300);
    expect(withPaid(doneTotal + 200).payoutReconciliationCents).toBe(-200);
    expect(withPaid(doneTotal - 300).remainingPayoutCents - withPaid(doneTotal - 300).openTotalCents).toBe(300);
  });

  it("treats an empty public transport tax-free yearly limit as zero", () => {
    const trip = { ...baseTrip, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 60, ticketPriceCents: 500 };
    const breakdown = calculatePublicTransportYearBreakdown([trip], 2026).get(trip.id);

    expect(breakdown?.publicTransportTaxFreeCents).toBe(0);
    expect(breakdown?.taxablePublicTransportSubsidyCents).toBe(5400);
    expect(breakdown?.transportDifferentialCents).toBe(6000);
  });

  it("caps the tax-free public transport ticket share by the yearly limit", () => {
    const trip = { ...baseTrip, transportType: "oeffi-zuschuss" as const, oneWayKilometers: 50, ticketPriceCents: 1500 };
    const breakdown = calculatePublicTransportYearBreakdown([trip], 2026, 3000).get(trip.id);

    expect(calculatePublicTransportPayoutCents(trip)).toBe(5000);
    expect(breakdown?.publicTransportTaxFreeCents).toBe(3000);
    expect(breakdown?.taxablePublicTransportSubsidyCents).toBe(2000);
    expect(breakdown?.transportDifferentialCents).toBe(2000);
  });

  it("uses only the remaining public transport tax-free yearly limit", () => {
    const first = { ...baseTrip, id: "first", transportType: "oeffi-zuschuss" as const, oneWayKilometers: 50, ticketPriceCents: 500 };
    const second = { ...baseTrip, id: "second", date: "2026-05-07", transportType: "oeffi-zuschuss" as const, oneWayKilometers: 50, ticketPriceCents: 1500 };
    const breakdown = calculatePublicTransportYearBreakdown([second, first], 2026, 2000);

    expect(breakdown.get(first.id)?.publicTransportTaxFreeCents).toBe(1000);
    expect(breakdown.get(second.id)?.publicTransportTaxFreeCents).toBe(1000);
    expect(breakdown.get(second.id)?.taxablePublicTransportSubsidyCents).toBe(4000);
    expect(breakdown.get(second.id)?.transportDifferentialCents).toBe(4000);
  });

  it("distributes the public transport tax-free limit chronologically and deterministically", () => {
    const trips: Trip[] = [
      { ...baseTrip, id: "fourth", date: "2026-05-08", startTime: "07:00", createdAt: "2026-05-01T08:00:00.000Z", transportType: "oeffi-zuschuss", oneWayKilometers: 50, ticketPriceCents: 1000 },
      { ...baseTrip, id: "first", date: "2026-05-07", startTime: "09:00", createdAt: "2026-05-01T09:00:00.000Z", transportType: "oeffi-zuschuss", oneWayKilometers: 50, ticketPriceCents: 1000 },
      { ...baseTrip, id: "second", date: "2026-05-07", startTime: "10:00", createdAt: "2026-05-01T07:00:00.000Z", transportType: "oeffi-zuschuss", oneWayKilometers: 50, ticketPriceCents: 1000 },
      { ...baseTrip, id: "third", date: "2026-05-08", startTime: "07:00", createdAt: "2026-05-01T08:00:00.000Z", transportType: "oeffi-zuschuss", oneWayKilometers: 50, ticketPriceCents: 1000 }
    ];
    const breakdown = calculatePublicTransportYearBreakdown(trips, 2026, 3000);

    expect(breakdown.get("first")?.publicTransportTaxFreeCents).toBe(2000);
    expect(breakdown.get("second")?.publicTransportTaxFreeCents).toBe(1000);
    expect(breakdown.get("third")?.publicTransportTaxFreeCents).toBe(0);
    expect(breakdown.get("fourth")?.publicTransportTaxFreeCents).toBe(0);
  });

  it("does not consume the public transport tax-free limit for standard transport subsidy", () => {
    const standard = { ...baseTrip, id: "standard", date: "2026-05-06", transportType: "befoerderungszuschuss" as const, oneWayKilometers: 50, ticketPriceCents: 2000 };
    const publicTransport = { ...baseTrip, id: "public", date: "2026-05-07", transportType: "oeffi-zuschuss" as const, oneWayKilometers: 50, ticketPriceCents: 1500 };
    const breakdown = calculatePublicTransportYearBreakdown([standard, publicTransport], 2026, 3000);

    expect(breakdown.get(standard.id)?.publicTransportTaxFreeCents).toBe(0);
    expect(breakdown.get(publicTransport.id)?.publicTransportTaxFreeCents).toBe(3000);
  });

  it("summarizes additional advertising costs for non-reimbursed trips", () => {
    const summary = summarizeTripsByYear([{ ...baseTrip, employerReimbursedCosts: false, durationMinutes: 301, perDiemCents: 1000, otherCostsCents: 850, oneWayKilometers: 10 }], 2026);
    expect(summary.totalCents).toBe(0);
    expect(summary.transportSubsidyCents).toBe(0);
    expect(summary.perDiemDifferentialCents).toBe(1500);
    expect(summary.transportDifferentialCents).toBe(1000);
    expect(summary.otherCostsDifferentialCents).toBe(850);
    expect(summary.differentialCents).toBe(3350);
    expect(summary.openTotalCents).toBe(0);
    expect(summary.openTransportDifferentialCents).toBe(1000);
    expect(summary.openOtherCostsDifferentialCents).toBe(850);
  });

  it("subtracts trip payments for the selected year from total payout", () => {
    const summary = summarizeTripsByYear([baseTrip], 2026, [basePayment, { ...basePayment, id: "payment-2", amountCents: 500 }]);

    expect(summary.totalCents).toBe(2700);
    expect(summary.paidCents).toBe(1500);
    expect(summary.remainingPayoutCents).toBe(1200);
  });

  it("ignores trip payments from other years", () => {
    const summary = summarizeTripsByYear([baseTrip], 2026, [basePayment, { ...basePayment, id: "payment-2", year: 2025, amountCents: 5000 }]);

    expect(summary.paidCents).toBe(1000);
    expect(summary.remainingPayoutCents).toBe(1700);
  });

  it("keeps overpaid trip years visible as negative remaining payout", () => {
    const summary = summarizeTripsByYear([baseTrip], 2026, [{ ...basePayment, amountCents: 3000 }]);

    expect(summary.remainingPayoutCents).toBe(-300);
  });
});

describe("selectableTransportTypes", () => {
  it("offers all transport types without a setting", () => {
    expect(selectableTransportTypes()).toEqual(["kilometergeld", "befoerderungszuschuss", "oeffi-zuschuss", "dienstauto", "sonstige"]);
    expect(selectableTransportTypes([])).toEqual(["kilometergeld", "befoerderungszuschuss", "oeffi-zuschuss", "dienstauto", "sonstige"]);
  });

  it("hides disabled transport subsidies", () => {
    expect(selectableTransportTypes(["befoerderungszuschuss"])).toEqual(["kilometergeld", "oeffi-zuschuss", "dienstauto", "sonstige"]);
    expect(selectableTransportTypes(["befoerderungszuschuss", "oeffi-zuschuss"])).toEqual(["kilometergeld", "dienstauto", "sonstige"]);
  });

  it("keeps a disabled transport type that an existing trip still uses", () => {
    expect(selectableTransportTypes(["befoerderungszuschuss"], [undefined, "befoerderungszuschuss"])).toEqual(["kilometergeld", "befoerderungszuschuss", "oeffi-zuschuss", "dienstauto", "sonstige"]);
  });

  it("never hides transport types that cannot be disabled", () => {
    expect(selectableTransportTypes(["kilometergeld", "sonstige"])).toEqual(["kilometergeld", "befoerderungszuschuss", "oeffi-zuschuss", "dienstauto", "sonstige"]);
  });
});
