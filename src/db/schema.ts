export const APP_NAME = "arbeits-dashboard";
export const APP_VERSION = "0.1.0";
export const BACKUP_SCHEMA_VERSION = "1.13.0";
export const DB_SCHEMA_VERSION = 13;

export type TodoPriority = "P1" | "P2" | "P3" | "P4";

export interface Todo {
  id: string;
  title: string;
  description: string;
  projectId?: string;
  dueDate?: string;
  priority: TodoPriority;
  labels: string[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TodoProject {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  id: "main";
  dailyTargetMinutes: number;
  weeklyTargetMinutes: number;
  flexLimitMinutes: number;
  flexStartMinutes: number | null;
  preferredWorkStartTime: string | null;
  preferredWorkEndTime: string | null;
  vacationEntitlementMinutes: number | null;
  vacationUsedMinutes: number;
  absenceRequestLeadDays?: number;
  absenceRequestUrgentDays?: number;
  publicTransportTaxFreeYearLimitCents?: number | null;
  publicTransportTaxFreeYearLimitsCents: Record<string, number | null>;
  disabledTransportTypes?: TripTransportType[];
  updatedAt: string;
}

export interface TimeEntry {
  id: string;
  date: string;
  startTime?: string;
  endTime?: string;
  breakMinutes: number;
  targetMinutes: number;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface FlexCorrection {
  id: string;
  date: string;
  oldValueMinutes: number;
  newValueMinutes: number;
  diffMinutes: number;
  note: string;
  createdAt: string;
}

export type PlannedAbsenceType = "vacation" | "flex" | "blocked";
export type PlannedAbsenceStatus = "planned" | "requested" | "booked";

export interface PlannedAbsence {
  id: string;
  date: string;
  type: PlannedAbsenceType;
  status: PlannedAbsenceStatus;
  bookedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VacationSummary {
  id: "current";
  year: number;
  entitlementMinutes: number | null;
  usedMinutes: number;
  updatedAt: string;
}

export interface AppMeta {
  id: "main";
  dbSchemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export type TripTransportType = "kilometergeld" | "befoerderungszuschuss" | "oeffi-zuschuss" | "dienstauto" | "sonstige";

export interface Trip {
  id: string;
  date: string;
  startTime?: string;
  endTime?: string;
  durationMinutes: number;
  reason: string;
  origin: string;
  destination: string;
  municipalityCode?: string;
  transportType: TripTransportType;
  oneWayKilometers: number;
  perDiemCents: number;
  otherCostsCents: number;
  otherCostsDescription: string;
  employerReimbursedCosts: boolean;
  ticketPriceCents?: number;
  publicTransportTicketQueryDate?: string;
  taxableTransportSubsidyCents: number;
  transportSubsidyTaxCents?: number;
  note: string;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedDestination {
  id: string;
  name: string;
  address: string;
  municipalityCode?: string;
  createdAt: string;
  updatedAt: string;
}

export type TripFileType = "google-maps-nachweis" | "dienstauto-nachweis" | "oebb-verbindungskosten" | "sonstiger-beleg";

export interface TripFile {
  id: string;
  tripId: string;
  type: TripFileType;
  fileName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  description: string;
  createdAt: string;
}

export interface TravelExpensePayment {
  id: string;
  year: number;
  date: string;
  amountCents: number;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type AuditPointCategory = "K3" | "K2" | "K1" | "K0" | "M2" | "M1" | "M0" | "G2" | "G1" | "G0";
export type AuditPointStatus = "in_progress" | "completed";

export interface AuditPointCase {
  id: string;
  name: string;
  taxNumber: string;
  firm: string;
  category: AuditPointCategory;
  periodStartYear: number;
  periodEndYear: number;
  additionalResultCents: number;
  manualPointsTenths?: number;
  manualPointsNote?: string;
  section99: boolean;
  submissionMonth: string;
  status: AuditPointStatus;
  submittedPointsTenths: number | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditPointGoal {
  id: string;
  year: number;
  targetPointsTenths: number;
  updatedAt: string;
}

export type UsoCaseStatus = "in_progress" | "completed";

export interface UsoCase {
  id: string;
  title: string;
  manualPointsTenths?: number;
  manualPointsNote?: string;
  submissionMonth: string;
  status: UsoCaseStatus;
  createdAt: string;
  updatedAt: string;
}

export interface UsoGoal {
  id: string;
  year: number;
  targetCount: number;
  updatedAt: string;
}

export type OtherMeasureStatus = "in_progress" | "completed";

export interface OtherMeasure {
  id: string;
  title: string;
  measureType: string;
  manualPointsTenths?: number;
  manualPointsNote?: string;
  submissionMonth: string;
  status: OtherMeasureStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BackupManifest {
  appName: typeof APP_NAME;
  schemaVersion: string;
  exportedAt: string;
  counts: Record<string, number>;
}

export interface BackupData {
  settings: Settings | null;
  timeEntries: TimeEntry[];
  flexCorrections: FlexCorrection[];
  vacationSummary: VacationSummary | null;
  appMeta: AppMeta | null;
  trips: Trip[];
  tripPayments: TravelExpensePayment[];
  savedDestinations: SavedDestination[];
  auditPointCases: AuditPointCase[];
  auditPointGoals: AuditPointGoal[];
  usoCases: UsoCase[];
  usoGoals: UsoGoal[];
  otherMeasures: OtherMeasure[];
  todos: Todo[];
  todoProjects: TodoProject[];
  plannedAbsences: PlannedAbsence[];
  files: TripFile[];
}

export interface BackupPayload {
  manifest: BackupManifest;
  data: BackupData;
}

export function defaultSettings(now = new Date()): Settings {
  return {
    id: "main",
    dailyTargetMinutes: 480,
    weeklyTargetMinutes: 2400,
    flexLimitMinutes: 6000,
    flexStartMinutes: null,
    preferredWorkStartTime: null,
    preferredWorkEndTime: null,
    vacationEntitlementMinutes: null,
    vacationUsedMinutes: 0,
    absenceRequestLeadDays: 14,
    absenceRequestUrgentDays: 7,
    publicTransportTaxFreeYearLimitsCents: {},
    updatedAt: now.toISOString()
  };
}
