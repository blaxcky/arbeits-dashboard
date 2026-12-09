import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditPointCase, BackupData, OtherMeasure, Settings, UsoCase } from "../db/schema";

const dbMocks = vi.hoisted(() => ({
  readAllData: vi.fn(),
  replaceAllData: vi.fn()
}));

vi.mock("../db/database", () => dbMocks);

const { exportBackup, importBackup, inspectBackup } = await import("./backup");

const screenshotBytes = new Uint8Array([137, 80, 78, 71, 13, 10]);
const screenshotDataUrl = `data:image/png;base64,${btoa(String.fromCharCode(...screenshotBytes))}`;

function backupSettings(): Settings {
  return {
    id: "main",
    dailyTargetMinutes: 480,
    weeklyTargetMinutes: 2400,
    flexLimitMinutes: 6000,
    flexStartMinutes: null,
    preferredWorkStartTime: "07:30",
    preferredWorkEndTime: null,
    vacationEntitlementMinutes: null,
    vacationUsedMinutes: 0,
    publicTransportTaxFreeYearLimitsCents: {},
    updatedAt: "2026-05-07T08:00:00.000Z"
  };
}

function backupData(): BackupData {
  return {
    settings: null,
    timeEntries: [],
    flexCorrections: [],
    vacationSummary: null,
    appMeta: null,
    trips: [
      {
        id: "trip-1",
        date: "2026-05-07",
        startTime: "08:00",
        endTime: "10:00",
        durationMinutes: 120,
        reason: "Termin",
        origin: "Wien",
        destination: "Graz",
        transportType: "dienstauto",
        oneWayKilometers: 180,
        perDiemCents: 0,
        otherCostsCents: 0,
        otherCostsDescription: "",
        employerReimbursedCosts: true,
        ticketPriceCents: 0,
        taxableTransportSubsidyCents: 0,
        transportSubsidyTaxCents: 0,
        note: "",
        done: false,
        createdAt: "2026-05-07T08:00:00.000Z",
        updatedAt: "2026-05-07T08:00:00.000Z"
      }
    ],
    tripPayments: [
      {
        id: "payment-1",
        year: 2026,
        date: "2026-05-10",
        amountCents: 12000,
        note: "Teilzahlung",
        createdAt: "2026-05-10T08:00:00.000Z",
        updatedAt: "2026-05-10T08:00:00.000Z"
      }
    ],
    auditPointCases: [
      {
        id: "point-1",
        name: "BP Muster",
        taxNumber: "12 345/6789",
        firm: "Kanzlei",
        category: "M1",
        periodStartYear: 2020,
        periodEndYear: 2022,
        additionalResultCents: 12500000,
        section99: false,
        submissionMonth: "2026-05",
        status: "completed",
        submittedPointsTenths: 60,
        submittedAt: "2026-05-10T08:00:00.000Z",
        createdAt: "2026-05-10T08:00:00.000Z",
        updatedAt: "2026-05-10T08:00:00.000Z"
      }
    ],
    auditPointGoals: [
      {
        id: "goal-2026",
        year: 2026,
        targetPointsTenths: 300,
        updatedAt: "2026-05-10T08:00:00.000Z"
      }
    ],
    usoCases: [
      {
        id: "uso-1",
        title: "USO Muster",
        submissionMonth: "2026-05",
        status: "completed",
        createdAt: "2026-05-10T08:00:00.000Z",
        updatedAt: "2026-05-10T08:00:00.000Z"
      }
    ],
    usoGoals: [
      {
        id: "uso-goal-2026",
        year: 2026,
        targetCount: 8,
        updatedAt: "2026-05-10T08:00:00.000Z"
      }
    ],
    otherMeasures: [
      {
        id: "other-1",
        title: "Nachschau Muster",
        measureType: "Registrierkassennachschau",
        submissionMonth: "2026-05",
        status: "completed",
        createdAt: "2026-05-10T08:00:00.000Z",
        updatedAt: "2026-05-10T08:00:00.000Z"
      }
    ],
    savedDestinations: [],
    todos: [],
    todoProjects: [],
    plannedAbsences: [],
    files: [
      {
        id: "file-1",
        tripId: "trip-1",
        type: "dienstauto-nachweis",
        fileName: "screenshot.png",
        mimeType: "image/png",
        size: screenshotBytes.length,
        dataUrl: screenshotDataUrl,
        description: "Screenshot",
        createdAt: "2026-05-07T08:01:00.000Z"
      }
    ]
  };
}

function withManualPointDefaults<T extends { auditPointCases?: AuditPointCase[]; usoCases?: UsoCase[]; otherMeasures?: OtherMeasure[] }>(data: T) {
  return {
    ...data,
    auditPointCases: (data.auditPointCases ?? []).map((pointCase) => ({ ...pointCase, manualPointsTenths: pointCase.manualPointsTenths ?? 0, manualPointsNote: pointCase.manualPointsNote ?? "" })),
    usoCases: (data.usoCases ?? []).map((pointCase) => ({ ...pointCase, manualPointsTenths: pointCase.manualPointsTenths ?? 0, manualPointsNote: pointCase.manualPointsNote ?? "" })),
    otherMeasures: (data.otherMeasures ?? []).map((measure) => ({ ...measure, manualPointsTenths: measure.manualPointsTenths ?? 0, manualPointsNote: measure.manualPointsNote ?? "" }))
  };
}

async function zipFileFrom(zip: JSZip, name = "backup.zip"): Promise<File> {
  const blob = await zip.generateAsync({ type: "blob" });
  return new File([blob], name, { type: "application/zip" });
}

async function makeZip(data: unknown, schemaVersion = "1.1.0"): Promise<File> {
  const zip = new JSZip();
  zip.file(
    "manifest.json",
    JSON.stringify({
      appName: "arbeits-dashboard",
      schemaVersion,
      exportedAt: "2026-05-07T08:02:00.000Z",
      counts: { timeEntries: 0, flexCorrections: 0, trips: 1, todos: 0, files: 1 }
    })
  );
  zip.file("data.json", JSON.stringify(data));
  return zipFileFrom(zip);
}

describe("backup service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exports screenshots as real ZIP files and keeps data.json metadata-only", async () => {
    dbMocks.readAllData.mockResolvedValue(backupData());

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { counts: { files: number } };
    const data = JSON.parse((await zip.file("data.json")?.async("string")) ?? "{}") as { files: Array<{ dataUrl?: string; path?: string }> };

    expect(manifest.counts.files).toBe(1);
    expect(data.files[0].dataUrl).toBeUndefined();
    expect(data.files[0].path).toBe("files/file-1-screenshot.png");
    expect(await zip.file("files/file-1-screenshot.png")?.async("uint8array")).toEqual(screenshotBytes);
  });

  it("exports backup schema 1.13.0", async () => {
    dbMocks.readAllData.mockResolvedValue(backupData());

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { schemaVersion: string };

    expect(manifest.schemaVersion).toBe("1.13.0");
  });

  it("exports trip payments in the backup counts and data", async () => {
    dbMocks.readAllData.mockResolvedValue(backupData());

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { counts: { tripPayments: number } };
    const data = JSON.parse((await zip.file("data.json")?.async("string")) ?? "{}") as { tripPayments: unknown[] };

    expect(manifest.counts.tripPayments).toBe(1);
    expect(data.tripPayments).toHaveLength(1);
  });

  it("exports audit point cases and goals in the backup counts and data", async () => {
    const backup = backupData();
    backup.auditPointCases[0].manualPointsTenths = 15;
    backup.auditPointCases[0].manualPointsNote = "COFAG";
    dbMocks.readAllData.mockResolvedValue(backup);

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { counts: { auditPointCases: number; auditPointGoals: number } };
    const data = JSON.parse((await zip.file("data.json")?.async("string")) ?? "{}") as { auditPointCases: Array<{ manualPointsTenths?: number; manualPointsNote?: string }>; auditPointGoals: unknown[] };

    expect(manifest.counts.auditPointCases).toBe(1);
    expect(manifest.counts.auditPointGoals).toBe(1);
    expect(data.auditPointCases).toHaveLength(1);
    expect(data.auditPointCases[0]).toMatchObject({ manualPointsTenths: 15, manualPointsNote: "COFAG" });
    expect(data.auditPointGoals).toHaveLength(1);
  });

  it("exports USO cases and goals in the backup counts and data", async () => {
    const backup = backupData();
    backup.usoCases[0].manualPointsTenths = 10;
    backup.usoCases[0].manualPointsNote = "Amtshilfe";
    dbMocks.readAllData.mockResolvedValue(backup);

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { counts: { usoCases: number; usoGoals: number } };
    const data = JSON.parse((await zip.file("data.json")?.async("string")) ?? "{}") as { usoCases: Array<{ manualPointsTenths?: number; manualPointsNote?: string }>; usoGoals: unknown[] };

    expect(manifest.counts.usoCases).toBe(1);
    expect(manifest.counts.usoGoals).toBe(1);
    expect(data.usoCases).toHaveLength(1);
    expect(data.usoCases[0]).toMatchObject({ manualPointsTenths: 10, manualPointsNote: "Amtshilfe" });
    expect(data.usoGoals).toHaveLength(1);
  });

  it("exports other measures in the backup counts and data", async () => {
    const backup = backupData();
    backup.otherMeasures[0].manualPointsTenths = 5;
    backup.otherMeasures[0].manualPointsNote = "Sonderauftrag";
    dbMocks.readAllData.mockResolvedValue(backup);

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { counts: { otherMeasures: number } };
    const data = JSON.parse((await zip.file("data.json")?.async("string")) ?? "{}") as { otherMeasures: Array<{ manualPointsTenths?: number; manualPointsNote?: string }> };

    expect(manifest.counts.otherMeasures).toBe(1);
    expect(data.otherMeasures).toHaveLength(1);
    expect(data.otherMeasures[0]).toMatchObject({ manualPointsTenths: 5, manualPointsNote: "Sonderauftrag" });
  });

  it("exports tasks and projects in the backup counts and data", async () => {
    const data = backupData();
    data.todos = [{ id: "todo-1", title: "Bescheid prüfen", description: "", projectId: "project-1", dueDate: "2026-07-30", priority: "P2", labels: ["Wichtig"], completedAt: null, createdAt: "2026-07-29T08:00:00.000Z", updatedAt: "2026-07-29T08:00:00.000Z" }];
    data.todoProjects = [{ id: "project-1", name: "Außenprüfung", sortOrder: 0, createdAt: "2026-07-29T08:00:00.000Z", updatedAt: "2026-07-29T08:00:00.000Z" }];
    dbMocks.readAllData.mockResolvedValue(data);

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { counts: { todos: number; todoProjects: number } };
    expect(manifest.counts).toMatchObject({ todos: 1, todoProjects: 1 });
  });

  it("exports planned absences in the backup counts and data", async () => {
    const data = backupData();
    data.plannedAbsences = [{ id: "absence-1", date: "2026-12-21", type: "vacation", status: "requested", createdAt: "2026-11-15T08:00:00.000Z", updatedAt: "2026-11-15T08:00:00.000Z" }];
    dbMocks.readAllData.mockResolvedValue(data);

    const blob = await exportBackup();
    const zip = await JSZip.loadAsync(blob);
    const manifest = JSON.parse((await zip.file("manifest.json")?.async("string")) ?? "{}") as { counts: { plannedAbsences: number } };
    const exported = JSON.parse((await zip.file("data.json")?.async("string")) ?? "{}") as { plannedAbsences: unknown[] };

    expect(manifest.counts.plannedAbsences).toBe(1);
    expect(exported.plannedAbsences).toEqual(data.plannedAbsences);
  });

  it("accepts blocked days in planned absences", async () => {
    const data = backupData();
    const { dataUrl: _dataUrl, ...fileMetadata } = data.files[0];
    const zip = new JSZip();
    const blocked = { id: "absence-1", date: "2026-12-15", type: "blocked", status: "planned", createdAt: "x", updatedAt: "x" };
    zip.file("manifest.json", JSON.stringify({ appName: "arbeits-dashboard", schemaVersion: "1.13.0", exportedAt: "2026-11-15T08:00:00.000Z", counts: {} }));
    zip.file("data.json", JSON.stringify({ ...data, files: [{ ...fileMetadata, path: "files/file-1-screenshot.png" }], plannedAbsences: [blocked] }));
    zip.file("files/file-1-screenshot.png", screenshotBytes);
    const file = new File([await zip.generateAsync({ type: "uint8array" })], "backup.zip", { type: "application/zip" });

    await expect(inspectBackup(file)).resolves.toMatchObject({ data: { plannedAbsences: [blocked] } });
  });

  it("rejects planned absences with an unknown type", async () => {
    const data = backupData();
    const { dataUrl: _dataUrl, ...fileMetadata } = data.files[0];
    const zip = new JSZip();
    zip.file("manifest.json", JSON.stringify({ appName: "arbeits-dashboard", schemaVersion: "1.13.0", exportedAt: "2026-11-15T08:00:00.000Z", counts: {} }));
    zip.file("data.json", JSON.stringify({ ...data, files: [{ ...fileMetadata, path: "files/file-1-screenshot.png" }], plannedAbsences: [{ id: "absence-1", date: "2026-12-21", type: "sick", status: "planned", createdAt: "x", updatedAt: "x" }] }));
    zip.file("files/file-1-screenshot.png", screenshotBytes);
    const file = new File([await zip.generateAsync({ type: "uint8array" })], "backup.zip", { type: "application/zip" });

    await expect(inspectBackup(file)).rejects.toThrow("Geplanter Urlaubstag: Art ist ungültig.");
  });

  it("imports new backups and restores TripFile dataUrl for IndexedDB", async () => {
    const data = backupData();
    const { dataUrl: _dataUrl, ...fileMetadata } = data.files[0];
    const zip = new JSZip();
    zip.file(
      "manifest.json",
      JSON.stringify({
        appName: "arbeits-dashboard",
        schemaVersion: "1.1.0",
        exportedAt: "2026-05-07T08:02:00.000Z",
        counts: { timeEntries: 0, flexCorrections: 0, trips: 1, todos: 0, files: 1 }
      })
    );
    zip.file("data.json", JSON.stringify({ ...data, files: [{ ...fileMetadata, path: "files/file-1-screenshot.png" }] }));
    zip.file("files/file-1-screenshot.png", screenshotBytes);

    await importBackup(await zipFileFrom(zip));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith(withManualPointDefaults(data));
  });

  it("keeps old inline dataUrl backups importable", async () => {
    const data = backupData();

    await importBackup(await makeZip(data, "1.0.0"));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith(withManualPointDefaults(data));
  });

  it("normalizes missing quick-select times in old backups to null", async () => {
    const { preferredWorkStartTime: _start, preferredWorkEndTime: _end, ...legacySettings } = backupSettings();
    const data = { ...backupData(), settings: legacySettings };

    await importBackup(await makeZip(data, "1.8.0"));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith({
      ...withManualPointDefaults(data),
      settings: { ...legacySettings, preferredWorkStartTime: null, preferredWorkEndTime: null }
    });
  });

  it("accepts nullable quick-select times and rejects malformed values", async () => {
    const validData = { ...backupData(), settings: backupSettings() };
    await expect(inspectBackup(await makeZip(validData, "1.9.0"))).resolves.toMatchObject({ data: validData });

    const invalidData = { ...validData, settings: { ...backupSettings(), preferredWorkStartTime: "7:30" } };
    await expect(inspectBackup(await makeZip(invalidData, "1.9.0"))).rejects.toThrow("Schnellwahl Dienstbeginn ist ungültig.");
  });

  it("accepts disabled transport types and rejects unknown ones", async () => {
    const validData = { ...backupData(), settings: { ...backupSettings(), disabledTransportTypes: ["befoerderungszuschuss" as const] } };
    await expect(inspectBackup(await makeZip(validData, "1.13.0"))).resolves.toMatchObject({ data: validData });

    const invalidData = { ...validData, settings: { ...backupSettings(), disabledTransportTypes: ["office"] } };
    await expect(inspectBackup(await makeZip(invalidData, "1.13.0"))).rejects.toThrow("Deaktivierte Fahrtkostenarten sind ungültig.");
  });

  it("normalizes old backups without trip payments to an empty list", async () => {
    const { tripPayments: _tripPayments, ...oldData } = backupData();

    await importBackup(await makeZip(oldData, "1.3.0"));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith({ ...withManualPointDefaults(oldData), tripPayments: [] });
  });

  it("normalizes old backups without audit points to empty lists", async () => {
    const { auditPointCases: _auditPointCases, auditPointGoals: _auditPointGoals, ...oldData } = backupData();

    await importBackup(await makeZip(oldData, "1.4.0"));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith({ ...withManualPointDefaults(oldData), auditPointCases: [], auditPointGoals: [] });
  });

  it("normalizes old backups without USO data to empty lists", async () => {
    const { usoCases: _usoCases, usoGoals: _usoGoals, ...oldData } = backupData();

    await importBackup(await makeZip(oldData, "1.5.0"));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith({ ...withManualPointDefaults(oldData), usoCases: [], usoGoals: [] });
  });

  it("normalizes old backups without other measures to an empty list", async () => {
    const { otherMeasures: _otherMeasures, ...oldData } = backupData();

    await importBackup(await makeZip(oldData, "1.6.0"));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith({ ...withManualPointDefaults(oldData), otherMeasures: [] });
  });

  it("normalizes old backups without tasks and projects to empty lists", async () => {
    const { todos: _todos, todoProjects: _todoProjects, ...oldData } = backupData();

    await importBackup(await makeZip(oldData, "1.9.0"));

    expect(dbMocks.replaceAllData).toHaveBeenCalledWith({ ...withManualPointDefaults(oldData), todos: [], todoProjects: [] });
  });

  it("rejects malformed tasks and projects", async () => {
    await expect(inspectBackup(await makeZip({ ...backupData(), todos: [{ id: "todo-1" }] }, "1.10.0"))).rejects.toThrow("Aufgabentitel fehlt.");
    await expect(inspectBackup(await makeZip({ ...backupData(), todoProjects: [{ id: "project-1" }] }, "1.10.0"))).rejects.toThrow("Aufgabenprojekt-Name fehlt.");
  });

  it("rejects backups with invalid other measures", async () => {
    const data = { ...backupData(), otherMeasures: [{ id: "other-1" }] };

    await expect(inspectBackup(await makeZip(data, "1.7.0"))).rejects.toThrow("Sonstige-Maßnahme-Titel fehlt.");
  });

  it("rejects new backups when the referenced evidence file is missing", async () => {
    const data = backupData();
    const { dataUrl: _dataUrl, ...fileMetadata } = data.files[0];
    const file = await makeZip({ ...data, files: [{ ...fileMetadata, path: "files/file-1-screenshot.png" }] });

    await expect(inspectBackup(file)).rejects.toThrow("Nachweis-Datei fehlt im Backup: files/file-1-screenshot.png");
  });
});
