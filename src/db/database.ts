import Dexie, { type Table } from "dexie";
import { currentYear } from "../lib/dates";
import {
  DB_SCHEMA_VERSION,
  type AuditPointCase,
  type AuditPointGoal,
  type BackupData,
  type AppMeta,
  type FlexCorrection,
  type OtherMeasure,
  type PlannedAbsence,
  type PlannedAbsenceStatus,
  type PlannedAbsenceType,
  type SavedDestination,
  type Settings,
  type Todo,
  type TodoProject,
  type TimeEntry,
  type Trip,
  type TripFile,
  type UsoCase,
  type UsoGoal,
  type TravelExpensePayment,
  type VacationSummary,
  defaultSettings
} from "./schema";
import { calculateAuditPointBreakdown } from "../modules/points/calculations";
import { calculateFlexBalance, calculateNextVacationUsedMinutes, entriesForFlexBalance } from "../modules/time/calculations";
import { absencesDueForBooking } from "../modules/time/absencePlanning";

class WorkDashboardDb extends Dexie {
  settings!: Table<Settings, string>;
  timeEntries!: Table<TimeEntry, string>;
  flexCorrections!: Table<FlexCorrection, string>;
  vacationSummary!: Table<VacationSummary, string>;
  appMeta!: Table<AppMeta, string>;
  trips!: Table<Trip, string>;
  files!: Table<TripFile, string>;
  savedDestinations!: Table<SavedDestination, string>;
  tripPayments!: Table<TravelExpensePayment, string>;
  auditPointCases!: Table<AuditPointCase, string>;
  auditPointGoals!: Table<AuditPointGoal, string>;
  usoCases!: Table<UsoCase, string>;
  usoGoals!: Table<UsoGoal, string>;
  otherMeasures!: Table<OtherMeasure, string>;
  todos!: Table<Todo, string>;
  todoProjects!: Table<TodoProject, string>;
  plannedAbsences!: Table<PlannedAbsence, string>;

  constructor() {
    super("arbeits-dashboard");
    this.version(1).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id"
    });
    this.version(2).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType"
    });
    this.version(3).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt"
    });
    this.version(4).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt"
    }).upgrade(async (tx) => {
      const trips = tx.table<Trip, string>("trips");
      await trips.toCollection().modify((trip) => {
        trip.durationMinutes = trip.startTime && trip.endTime ? trip.durationMinutes : 0;
        trip.perDiemCents = trip.startTime && trip.endTime ? trip.perDiemCents : 0;
        trip.transportSubsidyTaxCents = 0;
      });
    });
    this.version(5).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt"
    }).upgrade(async (tx) => {
      const trips = tx.table<Trip, string>("trips");
      await trips.toCollection().modify((trip) => {
        trip.employerReimbursedCosts = trip.employerReimbursedCosts ?? true;
      });
    });
    this.version(6).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date"
    });
    this.version(7).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date",
      auditPointCases: "id, submissionMonth, status, category",
      auditPointGoals: "id, &year"
    });
    this.version(8).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date",
      auditPointCases: "id, submissionMonth, status, category",
      auditPointGoals: "id, &year",
      usoCases: "id, submissionMonth, status",
      usoGoals: "id, &year"
    });
    this.version(9).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date",
      auditPointCases: "id, submissionMonth, status, category",
      auditPointGoals: "id, &year",
      usoCases: "id, submissionMonth, status",
      usoGoals: "id, &year",
      otherMeasures: "id, submissionMonth, status, measureType"
    });
    this.version(10).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date",
      auditPointCases: "id, submissionMonth, status, category",
      auditPointGoals: "id, &year",
      usoCases: "id, submissionMonth, status",
      usoGoals: "id, &year",
      otherMeasures: "id, submissionMonth, status, measureType",
      todos: "id, projectId, dueDate, completedAt, updatedAt",
      todoProjects: "id, sortOrder, updatedAt"
    });
    this.version(11).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date",
      auditPointCases: "id, submissionMonth, status, category",
      auditPointGoals: "id, &year",
      usoCases: "id, submissionMonth, status",
      usoGoals: "id, &year",
      otherMeasures: "id, submissionMonth, status, measureType",
      todos: "id, projectId, dueDate, completedAt, updatedAt",
      todoProjects: "id, sortOrder, updatedAt"
    }).upgrade(async (tx) => {
      await tx.table<AuditPointCase, string>("auditPointCases").toCollection().modify((pointCase) => {
        pointCase.manualPointsTenths = normalizeManualPoints(pointCase.manualPointsTenths);
      });
      await tx.table<UsoCase, string>("usoCases").toCollection().modify((pointCase) => {
        pointCase.manualPointsTenths = normalizeManualPoints(pointCase.manualPointsTenths);
      });
      await tx.table<OtherMeasure, string>("otherMeasures").toCollection().modify((measure) => {
        measure.manualPointsTenths = normalizeManualPoints(measure.manualPointsTenths);
      });
    });
    this.version(12).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date",
      auditPointCases: "id, submissionMonth, status, category",
      auditPointGoals: "id, &year",
      usoCases: "id, submissionMonth, status",
      usoGoals: "id, &year",
      otherMeasures: "id, submissionMonth, status, measureType",
      todos: "id, projectId, dueDate, completedAt, updatedAt",
      todoProjects: "id, sortOrder, updatedAt"
    }).upgrade(async (tx) => {
      await tx.table<AuditPointCase, string>("auditPointCases").toCollection().modify((pointCase) => {
        pointCase.manualPointsNote = normalizeManualPointsNote(pointCase.manualPointsNote, pointCase.manualPointsTenths);
      });
      await tx.table<UsoCase, string>("usoCases").toCollection().modify((pointCase) => {
        pointCase.manualPointsNote = normalizeManualPointsNote(pointCase.manualPointsNote, pointCase.manualPointsTenths);
      });
      await tx.table<OtherMeasure, string>("otherMeasures").toCollection().modify((measure) => {
        measure.manualPointsNote = normalizeManualPointsNote(measure.manualPointsNote, measure.manualPointsTenths);
      });
    });
    this.version(13).stores({
      settings: "id",
      timeEntries: "id, &date",
      flexCorrections: "id, date, createdAt",
      vacationSummary: "id, year",
      appMeta: "id",
      trips: "id, date, done, transportType",
      files: "id, tripId, type, createdAt",
      savedDestinations: "id, name, updatedAt",
      tripPayments: "id, year, date",
      auditPointCases: "id, submissionMonth, status, category",
      auditPointGoals: "id, &year",
      usoCases: "id, submissionMonth, status",
      usoGoals: "id, &year",
      otherMeasures: "id, submissionMonth, status, measureType",
      todos: "id, projectId, dueDate, completedAt, updatedAt",
      todoProjects: "id, sortOrder, updatedAt",
      plannedAbsences: "id, &date, status"
    });
  }
}

export const db = new WorkDashboardDb();

export async function ensureDefaults(): Promise<Settings> {
  const now = new Date().toISOString();
  let settings = await db.settings.get("main");
  if (!settings) {
    settings = defaultSettings();
    await db.settings.put(settings);
  } else if (
    settings.publicTransportTaxFreeYearLimitsCents === undefined
    || settings.preferredWorkStartTime === undefined
    || settings.preferredWorkEndTime === undefined
    || settings.absenceRequestLeadDays === undefined
    || settings.absenceRequestUrgentDays === undefined
  ) {
    settings = normalizeSettings(settings);
    await db.settings.put(settings);
  }

  const meta = await db.appMeta.get("main");
  if (!meta) {
    await db.appMeta.put({ id: "main", dbSchemaVersion: DB_SCHEMA_VERSION, createdAt: now, updatedAt: now });
  } else if (meta.dbSchemaVersion !== DB_SCHEMA_VERSION) {
    await db.appMeta.put({ ...meta, dbSchemaVersion: DB_SCHEMA_VERSION, updatedAt: now });
  }

  const vacation = await db.vacationSummary.get("current");
  if (!vacation) {
    await db.vacationSummary.put({
      id: "current",
      year: currentYear(),
      entitlementMinutes: settings.vacationEntitlementMinutes,
      usedMinutes: settings.vacationUsedMinutes,
      updatedAt: now
    });
  }

  return settings;
}

export async function getSettings(): Promise<Settings> {
  return ensureDefaults();
}

export async function updateSettings(patch: Partial<Omit<Settings, "id" | "updatedAt">>): Promise<Settings> {
  const current = await ensureDefaults();
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await db.settings.put(next);
  await db.vacationSummary.put({
    id: "current",
    year: currentYear(),
    entitlementMinutes: next.vacationEntitlementMinutes,
    usedMinutes: next.vacationUsedMinutes,
    updatedAt: next.updatedAt
  });
  return next;
}

export async function getTimeEntryByDate(date: string): Promise<TimeEntry | undefined> {
  return db.timeEntries.where("date").equals(date).first();
}

export async function upsertTimeEntry(input: Omit<TimeEntry, "id" | "createdAt" | "updatedAt">): Promise<TimeEntry> {
  return db.transaction("rw", db.timeEntries, async () => {
    const existing = await getTimeEntryByDate(input.date);
    const now = new Date().toISOString();
    const entry: TimeEntry = {
      ...input,
      id: existing?.id ?? crypto.randomUUID(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    await db.timeEntries.put(entry);
    return entry;
  });
}

export async function deleteTimeEntry(date: string): Promise<void> {
  const existing = await getTimeEntryByDate(date);
  if (existing) await db.timeEntries.delete(existing.id);
}

export async function listTimeEntries(): Promise<TimeEntry[]> {
  return db.timeEntries.orderBy("date").toArray();
}

export async function listFlexCorrections(): Promise<FlexCorrection[]> {
  return db.flexCorrections.orderBy("date").toArray();
}

export async function addFlexCorrection(input: Omit<FlexCorrection, "id" | "createdAt" | "diffMinutes">): Promise<FlexCorrection> {
  const correction = {
    ...input,
    id: crypto.randomUUID(),
    diffMinutes: input.newValueMinutes - input.oldValueMinutes,
    createdAt: new Date().toISOString()
  };
  await db.flexCorrections.put(correction);
  return correction;
}

export async function deleteFlexCorrection(id: string): Promise<void> {
  await db.flexCorrections.delete(id);
}

export async function listTrips(): Promise<Trip[]> {
  return db.trips.orderBy("date").reverse().toArray();
}

export async function upsertTrip(input: Omit<Trip, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<Trip> {
  const existing = input.id ? await db.trips.get(input.id) : undefined;
  const now = new Date().toISOString();
  const trip: Trip = {
    ...input,
    employerReimbursedCosts: input.employerReimbursedCosts ?? true,
    ticketPriceCents: input.ticketPriceCents ?? 0,
    publicTransportTicketQueryDate: input.transportType === "oeffi-zuschuss" ? input.publicTransportTicketQueryDate?.trim() || undefined : undefined,
    transportSubsidyTaxCents: 0,
    id: input.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  await db.trips.put(trip);
  return trip;
}

export async function listSavedDestinations(): Promise<SavedDestination[]> {
  return db.savedDestinations.orderBy("updatedAt").reverse().toArray();
}

export async function upsertSavedDestination(input: Omit<SavedDestination, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<SavedDestination> {
  const existing = input.id ? await db.savedDestinations.get(input.id) : undefined;
  const now = new Date().toISOString();
  const destination: SavedDestination = {
    id: input.id ?? crypto.randomUUID(),
    name: input.name.trim(),
    address: input.address.trim(),
    municipalityCode: input.municipalityCode?.trim() || undefined,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  await db.savedDestinations.put(destination);
  return destination;
}

export async function deleteSavedDestination(id: string): Promise<void> {
  await db.savedDestinations.delete(id);
}

export async function deleteTrip(id: string): Promise<void> {
  await db.transaction("rw", [db.trips, db.files], async () => {
    await db.trips.delete(id);
    await db.files.where("tripId").equals(id).delete();
  });
}

export async function listTripFiles(): Promise<TripFile[]> {
  return db.files.orderBy("createdAt").reverse().toArray();
}

export async function addTripFile(input: Omit<TripFile, "id" | "createdAt">): Promise<TripFile> {
  const file: TripFile = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString()
  };
  await db.files.put(file);
  return file;
}

export async function deleteTripFile(id: string): Promise<void> {
  await db.files.delete(id);
}

export async function listTripPayments(): Promise<TravelExpensePayment[]> {
  return db.tripPayments.orderBy("date").reverse().toArray();
}

export async function upsertTripPayment(input: Omit<TravelExpensePayment, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<TravelExpensePayment> {
  const existing = input.id ? await db.tripPayments.get(input.id) : undefined;
  const now = new Date().toISOString();
  const payment: TravelExpensePayment = {
    id: input.id ?? crypto.randomUUID(),
    year: input.year,
    date: input.date,
    amountCents: Math.max(Math.round(input.amountCents), 0),
    note: input.note.trim(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  await db.tripPayments.put(payment);
  return payment;
}

export async function deleteTripPayment(id: string): Promise<void> {
  await db.tripPayments.delete(id);
}

export async function listAuditPointCases(): Promise<AuditPointCase[]> {
  return (await db.auditPointCases.orderBy("submissionMonth").reverse().toArray()).map(normalizeAuditPointCase);
}

export async function upsertAuditPointCase(input: Omit<AuditPointCase, "id" | "createdAt" | "updatedAt" | "submittedPointsTenths" | "submittedAt"> & { id?: string; submittedPointsTenths?: number | null; submittedAt?: string | null }): Promise<AuditPointCase> {
  const existing = input.id ? await db.auditPointCases.get(input.id) : undefined;
  const now = new Date().toISOString();
  const statusChangedToCompleted = input.status === "completed" && existing?.status !== "completed";
  const staysCompleted = input.status === "completed" && existing?.status === "completed";
  const draft = {
    id: input.id ?? crypto.randomUUID(),
    name: input.name.trim(),
    taxNumber: input.taxNumber.trim(),
    firm: input.firm.trim(),
    category: input.category,
    periodStartYear: input.periodStartYear,
    periodEndYear: input.periodEndYear,
    additionalResultCents: Math.max(Math.round(input.additionalResultCents), 0),
    manualPointsTenths: normalizeManualPoints(input.manualPointsTenths),
    manualPointsNote: normalizeManualPointsNote(input.manualPointsNote, input.manualPointsTenths),
    section99: input.section99,
    submissionMonth: input.submissionMonth,
    status: input.status,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  const submittedPointsTenths = statusChangedToCompleted
    ? calculateAuditPointBreakdown(draft).automaticTotalTenths
    : staysCompleted
      ? existing.submittedPointsTenths
      : input.submittedPointsTenths ?? null;
  const pointCase: AuditPointCase = {
    ...draft,
    submittedPointsTenths,
    submittedAt: input.status === "completed" ? (statusChangedToCompleted ? now : existing?.submittedAt ?? input.submittedAt ?? now) : null
  };
  await db.auditPointCases.put(pointCase);
  return pointCase;
}

export async function deleteAuditPointCase(id: string): Promise<void> {
  await db.auditPointCases.delete(id);
}

export async function listAuditPointGoals(): Promise<AuditPointGoal[]> {
  return db.auditPointGoals.orderBy("year").reverse().toArray();
}

export async function upsertAuditPointGoal(input: Omit<AuditPointGoal, "id" | "updatedAt"> & { id?: string }): Promise<AuditPointGoal> {
  const goal: AuditPointGoal = {
    id: input.id ?? `goal-${input.year}`,
    year: input.year,
    targetPointsTenths: Math.max(Math.round(input.targetPointsTenths), 0),
    updatedAt: new Date().toISOString()
  };
  await db.auditPointGoals.put(goal);
  return goal;
}

export async function listUsoCases(): Promise<UsoCase[]> {
  return (await db.usoCases.orderBy("submissionMonth").reverse().toArray()).map(normalizeUsoCase);
}

export async function upsertUsoCase(input: Omit<UsoCase, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<UsoCase> {
  const existing = input.id ? await db.usoCases.get(input.id) : undefined;
  const now = new Date().toISOString();
  const usoCase: UsoCase = {
    id: input.id ?? crypto.randomUUID(),
    title: input.title.trim(),
    manualPointsTenths: normalizeManualPoints(input.manualPointsTenths),
    manualPointsNote: normalizeManualPointsNote(input.manualPointsNote, input.manualPointsTenths),
    submissionMonth: input.submissionMonth,
    status: input.status,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  await db.usoCases.put(usoCase);
  return usoCase;
}

export async function deleteUsoCase(id: string): Promise<void> {
  await db.usoCases.delete(id);
}

export async function listUsoGoals(): Promise<UsoGoal[]> {
  return db.usoGoals.orderBy("year").reverse().toArray();
}

export async function upsertUsoGoal(input: Omit<UsoGoal, "id" | "updatedAt"> & { id?: string }): Promise<UsoGoal> {
  const goal: UsoGoal = {
    id: input.id ?? `uso-goal-${input.year}`,
    year: input.year,
    targetCount: Math.max(Math.round(input.targetCount), 0),
    updatedAt: new Date().toISOString()
  };
  await db.usoGoals.put(goal);
  return goal;
}

export async function listOtherMeasures(): Promise<OtherMeasure[]> {
  return (await db.otherMeasures.orderBy("submissionMonth").reverse().toArray()).map(normalizeOtherMeasure);
}

export async function upsertOtherMeasure(input: Omit<OtherMeasure, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<OtherMeasure> {
  const existing = input.id ? await db.otherMeasures.get(input.id) : undefined;
  const now = new Date().toISOString();
  const measure: OtherMeasure = {
    id: input.id ?? crypto.randomUUID(),
    title: input.title.trim(),
    measureType: input.measureType.trim(),
    manualPointsTenths: normalizeManualPoints(input.manualPointsTenths),
    manualPointsNote: normalizeManualPointsNote(input.manualPointsNote, input.manualPointsTenths),
    submissionMonth: input.submissionMonth,
    status: input.status,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  await db.otherMeasures.put(measure);
  return measure;
}

export async function deleteOtherMeasure(id: string): Promise<void> {
  await db.otherMeasures.delete(id);
}

function cleanTodoLabels(labels: string[]): string[] {
  return [...new Set(labels.map((label) => label.trim()).filter(Boolean))];
}

export async function listTodos(): Promise<Todo[]> {
  return db.todos.orderBy("updatedAt").reverse().toArray();
}

export async function upsertTodo(input: Omit<Todo, "id" | "createdAt" | "updatedAt"> & { id?: string }): Promise<Todo> {
  const existing = input.id ? await db.todos.get(input.id) : undefined;
  const now = new Date().toISOString();
  const todo: Todo = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    title: input.title.trim(),
    description: input.description.trim(),
    projectId: input.projectId || undefined,
    dueDate: input.dueDate || undefined,
    labels: cleanTodoLabels(input.labels),
    completedAt: input.completedAt ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  await db.todos.put(todo);
  return todo;
}

export async function setTodoCompleted(id: string, completed: boolean): Promise<void> {
  await db.todos.update(id, { completedAt: completed ? new Date().toISOString() : null, updatedAt: new Date().toISOString() });
}

export async function deleteTodo(id: string): Promise<void> {
  await db.todos.delete(id);
}

export async function listTodoProjects(): Promise<TodoProject[]> {
  return db.todoProjects.orderBy("sortOrder").toArray();
}

export async function upsertTodoProject(input: { id?: string; name: string; sortOrder?: number }): Promise<TodoProject> {
  const existing = input.id ? await db.todoProjects.get(input.id) : undefined;
  const name = input.name.trim();
  const duplicate = await db.todoProjects.filter((project) => project.id !== input.id && project.name.toLocaleLowerCase("de-AT") === name.toLocaleLowerCase("de-AT")).first();
  if (!name) throw new Error("Projektname darf nicht leer sein.");
  if (duplicate) throw new Error("Ein Projekt mit diesem Namen existiert bereits.");
  const now = new Date().toISOString();
  const project: TodoProject = {
    id: input.id ?? crypto.randomUUID(),
    name,
    sortOrder: input.sortOrder ?? existing?.sortOrder ?? await db.todoProjects.count(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  await db.todoProjects.put(project);
  return project;
}

export async function deleteTodoProject(id: string): Promise<void> {
  await db.transaction("rw", [db.todoProjects, db.todos], async () => {
    await db.todos.where("projectId").equals(id).modify({ projectId: undefined, updatedAt: new Date().toISOString() });
    await db.todoProjects.delete(id);
  });
}

export async function listPlannedAbsences(): Promise<PlannedAbsence[]> {
  return db.plannedAbsences.orderBy("date").toArray();
}

export async function setPlannedAbsence(date: string, type: PlannedAbsenceType): Promise<PlannedAbsence> {
  return db.transaction("rw", db.plannedAbsences, async () => {
    const existing = await db.plannedAbsences.where("date").equals(date).first();
    if (existing?.status === "booked") return existing;
    // Leave and blocked days never replace each other: the existing entry has to be removed first.
    if (existing && (existing.type === "blocked") !== (type === "blocked")) return existing;
    const now = new Date().toISOString();
    const absence: PlannedAbsence = {
      id: existing?.id ?? crypto.randomUUID(),
      date,
      type,
      status: existing && existing.type === type ? existing.status : "planned",
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    await db.plannedAbsences.put(absence);
    return absence;
  });
}

export async function deletePlannedAbsence(id: string): Promise<void> {
  const existing = await db.plannedAbsences.get(id);
  if (existing && existing.status !== "booked") await db.plannedAbsences.delete(id);
}

export async function setPlannedAbsenceStatus(ids: string[], status: Exclude<PlannedAbsenceStatus, "booked">): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction("rw", db.plannedAbsences, async () => {
    for (const id of ids) {
      const existing = await db.plannedAbsences.get(id);
      if (existing && existing.status !== "booked" && existing.type !== "blocked") await db.plannedAbsences.put({ ...existing, status, updatedAt: now });
    }
  });
}

export async function bookPlannedAbsences(ids: string[], today: string): Promise<PlannedAbsence[]> {
  return db.transaction("rw", [db.settings, db.vacationSummary, db.appMeta, db.timeEntries, db.flexCorrections, db.plannedAbsences], async () => {
    const absences = (await db.plannedAbsences.bulkGet(ids))
      .filter((absence): absence is PlannedAbsence => Boolean(absence) && absence?.status !== "booked" && absence?.type !== "blocked")
      .sort((left, right) => left.date.localeCompare(right.date));
    if (absences.length === 0) return [];
    let settings = await ensureDefaults();
    const entries = await db.timeEntries.toArray();
    const booked: PlannedAbsence[] = [];
    for (const absence of absences) {
      const now = new Date().toISOString();
      if (absence.type === "vacation") {
        const nextUsed = calculateNextVacationUsedMinutes(settings.vacationEntitlementMinutes, settings.vacationUsedMinutes, settings.dailyTargetMinutes || 480);
        if (nextUsed !== settings.vacationUsedMinutes) settings = await updateSettings({ vacationUsedMinutes: nextUsed });
      } else {
        const corrections = await db.flexCorrections.toArray();
        const flex = calculateFlexBalance(settings.flexStartMinutes ?? 0, entriesForFlexBalance(entries, today), corrections);
        await addFlexCorrection({ date: absence.date, oldValueMinutes: flex, newValueMinutes: flex - (settings.dailyTargetMinutes || 480), note: "Gleittag laut Planung" });
      }
      const next: PlannedAbsence = { ...absence, status: "booked", bookedAt: now, updatedAt: now };
      await db.plannedAbsences.put(next);
      booked.push(next);
    }
    return booked;
  });
}

export async function bookDuePlannedAbsences(today: string): Promise<PlannedAbsence[]> {
  const due = absencesDueForBooking(await listPlannedAbsences(), today);
  if (due.length === 0) return [];
  return bookPlannedAbsences(due.map((absence) => absence.id), today);
}

export async function readAllData(): Promise<BackupData> {
  await ensureDefaults();
  return {
    settings: (await db.settings.get("main")) ?? null,
    timeEntries: await db.timeEntries.toArray(),
    flexCorrections: await db.flexCorrections.toArray(),
    vacationSummary: (await db.vacationSummary.get("current")) ?? null,
    appMeta: (await db.appMeta.get("main")) ?? null,
    trips: await db.trips.toArray(),
    tripPayments: await db.tripPayments.toArray(),
    savedDestinations: await db.savedDestinations.toArray(),
    auditPointCases: (await db.auditPointCases.toArray()).map(normalizeAuditPointCase),
    auditPointGoals: await db.auditPointGoals.toArray(),
    usoCases: (await db.usoCases.toArray()).map(normalizeUsoCase),
    usoGoals: await db.usoGoals.toArray(),
    otherMeasures: (await db.otherMeasures.toArray()).map(normalizeOtherMeasure),
    todos: await db.todos.toArray(),
    todoProjects: await db.todoProjects.toArray(),
    plannedAbsences: await db.plannedAbsences.toArray(),
    files: await db.files.toArray()
  };
}

export async function replaceAllData(data: BackupData): Promise<void> {
  await db.transaction("rw", [db.settings, db.timeEntries, db.flexCorrections, db.vacationSummary, db.appMeta, db.trips, db.files, db.savedDestinations, db.tripPayments, db.auditPointCases, db.auditPointGoals, db.usoCases, db.usoGoals, db.otherMeasures, db.todos, db.todoProjects, db.plannedAbsences], async () => {
    await Promise.all([db.settings.clear(), db.timeEntries.clear(), db.flexCorrections.clear(), db.vacationSummary.clear(), db.appMeta.clear(), db.trips.clear(), db.files.clear(), db.savedDestinations.clear(), db.tripPayments.clear(), db.auditPointCases.clear(), db.auditPointGoals.clear(), db.usoCases.clear(), db.usoGoals.clear(), db.otherMeasures.clear(), db.todos.clear(), db.todoProjects.clear(), db.plannedAbsences.clear()]);
    if (data.settings) await db.settings.put(normalizeSettings(data.settings));
    await db.timeEntries.bulkPut(data.timeEntries);
    await db.flexCorrections.bulkPut(data.flexCorrections);
    if (data.vacationSummary) await db.vacationSummary.put(data.vacationSummary);
    if (data.appMeta) await db.appMeta.put(data.appMeta);
    await db.trips.bulkPut(data.trips.map(normalizeTrip));
    await db.files.bulkPut(data.files);
    await db.savedDestinations.bulkPut(data.savedDestinations ?? []);
    await db.tripPayments.bulkPut((data.tripPayments ?? []).map(normalizeTripPayment));
    await db.auditPointCases.bulkPut((data.auditPointCases ?? []).map(normalizeAuditPointCase));
    await db.auditPointGoals.bulkPut((data.auditPointGoals ?? []).map(normalizeAuditPointGoal));
    await db.usoCases.bulkPut((data.usoCases ?? []).map(normalizeUsoCase));
    await db.usoGoals.bulkPut((data.usoGoals ?? []).map(normalizeUsoGoal));
    await db.otherMeasures.bulkPut((data.otherMeasures ?? []).map(normalizeOtherMeasure));
    await db.todos.bulkPut(data.todos ?? []);
    await db.todoProjects.bulkPut(data.todoProjects ?? []);
    await db.plannedAbsences.bulkPut(data.plannedAbsences ?? []);
  });
  await ensureDefaults();
}

export async function deleteAllLocalData(): Promise<void> {
  await db.transaction("rw", [db.settings, db.timeEntries, db.flexCorrections, db.vacationSummary, db.appMeta, db.trips, db.files, db.savedDestinations, db.tripPayments, db.auditPointCases, db.auditPointGoals, db.usoCases, db.usoGoals, db.otherMeasures, db.todos, db.todoProjects, db.plannedAbsences], async () => {
    await Promise.all([db.settings.clear(), db.timeEntries.clear(), db.flexCorrections.clear(), db.vacationSummary.clear(), db.appMeta.clear(), db.trips.clear(), db.files.clear(), db.savedDestinations.clear(), db.tripPayments.clear(), db.auditPointCases.clear(), db.auditPointGoals.clear(), db.usoCases.clear(), db.usoGoals.clear(), db.otherMeasures.clear(), db.todos.clear(), db.todoProjects.clear(), db.plannedAbsences.clear()]);
  });
}

function normalizeTrip(trip: Trip): Trip {
  return {
    ...trip,
    employerReimbursedCosts: trip.employerReimbursedCosts ?? true,
    durationMinutes: trip.startTime && trip.endTime ? trip.durationMinutes : 0,
    perDiemCents: trip.startTime && trip.endTime ? trip.perDiemCents : 0,
    taxableTransportSubsidyCents: trip.taxableTransportSubsidyCents ?? 0,
    transportSubsidyTaxCents: 0,
    ticketPriceCents: trip.ticketPriceCents ?? 0,
    publicTransportTicketQueryDate: trip.transportType === "oeffi-zuschuss" ? trip.publicTransportTicketQueryDate?.trim() || undefined : undefined,
    note: trip.note ?? ""
  };
}

function normalizeSettings(settings: Settings): Settings {
  const legacyYearLimitCents = settings.publicTransportTaxFreeYearLimitCents;
  const existingYearLimits = settings.publicTransportTaxFreeYearLimitsCents ?? {};
  const publicTransportTaxFreeYearLimitsCents = legacyYearLimitCents === undefined
    ? existingYearLimits
    : { [String(currentYear())]: legacyYearLimitCents, ...existingYearLimits };

  return {
    ...settings,
    preferredWorkStartTime: settings.preferredWorkStartTime ?? null,
    preferredWorkEndTime: settings.preferredWorkEndTime ?? null,
    absenceRequestLeadDays: settings.absenceRequestLeadDays ?? 14,
    absenceRequestUrgentDays: settings.absenceRequestUrgentDays ?? 7,
    publicTransportTaxFreeYearLimitCents: undefined,
    publicTransportTaxFreeYearLimitsCents
  };
}

function normalizeTripPayment(payment: TravelExpensePayment): TravelExpensePayment {
  return {
    ...payment,
    year: payment.year,
    date: payment.date,
    amountCents: Math.max(Math.round(payment.amountCents), 0),
    note: payment.note ?? "",
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt
  };
}

function normalizeAuditPointCase(pointCase: AuditPointCase): AuditPointCase {
  return {
    ...pointCase,
    name: pointCase.name ?? "",
    taxNumber: pointCase.taxNumber ?? "",
    firm: pointCase.firm ?? "",
    additionalResultCents: Math.max(Math.round(pointCase.additionalResultCents), 0),
    manualPointsTenths: normalizeManualPoints(pointCase.manualPointsTenths),
    manualPointsNote: normalizeManualPointsNote(pointCase.manualPointsNote, pointCase.manualPointsTenths),
    section99: Boolean(pointCase.section99),
    submittedPointsTenths: pointCase.submittedPointsTenths ?? null,
    submittedAt: pointCase.submittedAt ?? null
  };
}

function normalizeAuditPointGoal(goal: AuditPointGoal): AuditPointGoal {
  return {
    ...goal,
    id: goal.id || `goal-${goal.year}`,
    targetPointsTenths: Math.max(Math.round(goal.targetPointsTenths), 0)
  };
}

function normalizeUsoCase(usoCase: UsoCase): UsoCase {
  return {
    ...usoCase,
    title: usoCase.title ?? "",
    manualPointsTenths: normalizeManualPoints(usoCase.manualPointsTenths),
    manualPointsNote: normalizeManualPointsNote(usoCase.manualPointsNote, usoCase.manualPointsTenths),
    submissionMonth: usoCase.submissionMonth ?? "",
    status: usoCase.status === "completed" ? "completed" : "in_progress"
  };
}

function normalizeUsoGoal(goal: UsoGoal): UsoGoal {
  return {
    ...goal,
    id: goal.id || `uso-goal-${goal.year}`,
    targetCount: Math.max(Math.round(goal.targetCount), 0)
  };
}

function normalizeOtherMeasure(measure: OtherMeasure): OtherMeasure {
  return {
    ...measure,
    title: measure.title ?? "",
    measureType: measure.measureType ?? "",
    manualPointsTenths: normalizeManualPoints(measure.manualPointsTenths),
    manualPointsNote: normalizeManualPointsNote(measure.manualPointsNote, measure.manualPointsTenths),
    submissionMonth: measure.submissionMonth ?? "",
    status: measure.status === "completed" ? "completed" : "in_progress"
  };
}

function normalizeManualPoints(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(Math.round(value), 0);
}

function normalizeManualPointsNote(value: string | null | undefined, manualPointsTenths: number | null | undefined): string {
  return normalizeManualPoints(manualPointsTenths) > 0 && typeof value === "string" ? value.trim() : "";
}
