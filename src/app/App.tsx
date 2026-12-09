import {
  ArrowClockwise,
  ArrowRight,
  Briefcase,
  CalendarBlank,
  CalendarCheck,
  CaretDown,
  CaretLeft,
  CaretRight,
  Check,
  CaretDoubleLeft,
  CaretDoubleRight,
  Car,
  ChartBar,
  CheckCircle,
  ClipboardText,
  Copy,
  Database,
  DotsThreeVertical,
  DownloadSimple,
  Gear,
  House,
  ListChecks,
  Money,
  MagnifyingGlass,
  MapTrifold,
  MapPin,
  Minus,
  NotePencil,
  PencilSimple,
  Plus,
  Receipt,
  Printer,
  PushPin,
  Target,
  Trash,
  X,
  UploadSimple,
  Warning,
  type Icon
} from "@phosphor-icons/react";
import { type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HashRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { useRegisterSW } from "virtual:pwa-register/react";
import type { AuditPointCase, AuditPointCategory, OtherMeasure, PlannedAbsence, SavedDestination, Settings, TimeEntry, UsoCase, TravelExpensePayment, Trip, TripFile, TripFileType, TripTransportType } from "../db/schema";
import { backupFileName, downloadBackup, importBackup, inspectBackup } from "../services/backup";
import { resetServiceWorkerAndCaches } from "../services/pwa";
import { addDays, currentYear, formatDateKey, isValidDateKey, isoWeekDays, parseDateKey, startOfIsoWeek, todayKey, weekdayName } from "../lib/dates";
import { formatAbsoluteMinutes, formatDays, formatMinutes, formatSignedMinutes, formatWholeDays, minutesToHourInput, parseHoursToMinutes } from "../lib/format";
import {
  calculateDay,
  calculateFlexBalance,
  calculateRequiredYearConsumption,
  calculateVacation,
  calculateWeek,
  entriesForFlexBalance
} from "../modules/time/calculations";
import { completedWeekDelta, formatShortDayLabel, formatWeekRange, isoWeekNumber, TIMELINE_HOUR_LABELS, timelinePercent, weekLine, type WeekLine } from "../modules/time/dashboard";
import {
  calculateDomesticPerDiemCents,
  calculateOtherCostsDifferentialCents,
  calculatePerDiemDifferentialCents,
  calculatePublicTransportPayoutCents,
  calculatePublicTransportTicketRoundTripCents,
  calculatePublicTransportYearBreakdown,
  calculateTaxablePublicTransportSubsidyCents,
  calculateTaxPerDiemCents,
  calculateTransportDifferentialCents,
  calculateTripDifferentialCents,
  calculateTripDurationMinutes,
  calculateTripTotalCents,
  calculateTripTravelCostCents,
  remainingTransportSubsidyYearLimitCents,
  summarizeTripsByYear,
  summarizeTripsByYearMonth,
  TRIP_RULES,
  DISABLEABLE_TRANSPORT_TYPES,
  isTransportTypeEnabled,
  selectableTransportTypes,
  TRANSPORT_LABELS
} from "../modules/expenses/calculations";
import { buildTripAdvertisingCostsExportRows, buildTripAdvertisingCostsPrintHtml, summarizeTripAdvertisingCostsExport } from "../modules/expenses/advertisingCostsExport";
import {
  AUDIT_POINT_CATEGORIES,
  AUDIT_POINT_CATEGORY_RULES,
  calculateAuditPointBreakdown,
  buildOtherMeasureTypeBreakdown,
  compareAuditPointCases,
  compareOtherMeasures,
  compareUsoCases,
  formatMonthName,
  isAuditPointCategory,
  pointsForAuditCase,
  pointsForOtherMeasure,
  pointsForUsoCase,
  summarizeAuditPoints,
  usoTargetForYear
} from "../modules/points/calculations";
import { downloadPointsYearWorkbook } from "../modules/points/yearExport";
import { formatPointMonthLabel, groupPointCasesByMonth, summarizePointCaseOverview } from "../modules/points/overview";
import { buildPointYearCases, niceAxisScale, summarizePointYear, type PointYearCase, type PointYearSummary, type PointYearTab } from "../modules/points/yearOverview";
import { formatTripMonthName, groupTripsByMonth, splitTripDateLabel, summarizeTripList, tripCostShares, tripSubmissionStatus } from "../modules/expenses/tripOverview";
import { findMunicipalityForAddress, municipalityQueryFromAddress, municipalitySearchText, parseMunicipalitiesXml, type Municipality } from "../modules/expenses/municipalities";
import { APP_VERSION } from "../db/schema";
import { useWorkData } from "./useWorkData";
import { TodosView } from "../modules/todos/TodosView";
import { AbsencePlanningView, AbsenceRequestHint, absencePlanHeadline, computeAbsencePlanning, daysLabel, PlannedDayNotice, PlanBar } from "../modules/time/AbsencePlanningView";
import { ABSENCE_TYPE_LABELS, ABSENCE_TYPE_LETTERS } from "../modules/time/absencePlanning";
import {
  applyPointFormStatus,
  applyPointSubmissionMonth,
  completedCurrentMonthLabel,
  COMPLETED_CURRENT_MONTH,
  normalizePointFormStatus,
  type PointFormStatus
} from "../modules/points/formStatus";

const navItems = [
  { to: "/", label: "Dashboard", icon: House },
  { to: "/reisekosten", label: "Reisekosten", icon: Briefcase },
  { to: "/punkte", label: "Fallübersicht", icon: ChartBar },
  { to: "/aufgaben", label: "Aufgaben", icon: ListChecks },
  { to: "/einstellungen", label: "Einstellungen", icon: Gear }
];

const DEFAULT_TRIP_ORIGIN = "Finanzamt Österreich - Dienststelle Bruck Eisenstadt Oberwart, Neusiedler Str. 46, 7001 Eisenstadt";
const DASHBOARD_SIDEBAR_COLLAPSED_KEY = "arbeits-dashboard.sidebar-collapsed";
type Toast = { id: string; text: string };
type TripEvidenceZone = "google-maps" | "ticket-price" | "other";
const TRIP_EVIDENCE_ZONES: Array<{ key: TripEvidenceZone; title: string; emptyText: string; icon: Icon }> = [
  { key: "google-maps", title: "Google Maps", emptyText: "Noch kein Google-Maps-Screenshot gespeichert.", icon: MapTrifold },
  { key: "ticket-price", title: "Ticketpreis", emptyText: "Noch kein Ticketpreis-Screenshot gespeichert.", icon: Receipt },
  { key: "other", title: "Sonstige Screenshots", emptyText: "Noch kein sonstiger Screenshot gespeichert.", icon: ClipboardText }
];
type OpenTripField = {
  group: "travel" | "route" | "costs" | "remarks";
  label: string;
  value: string;
  ready: boolean;
  layout: "short" | "wide";
  unit?: string;
};

const openTripCopyGroups: { key: OpenTripField["group"]; title: string; icon: Icon }[] = [
  { key: "travel", title: "Reisedaten", icon: CalendarBlank },
  { key: "route", title: "Route", icon: MapTrifold },
  { key: "costs", title: "Fahrtkosten", icon: Car },
  { key: "remarks", title: "Bemerkungen", icon: NotePencil }
];

export function App() {
  const data = useWorkData();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const { updateServiceWorker } = useRegisterSW({
    immediate: true,
    onNeedRefresh: () => setUpdateAvailable(true)
  });

  const showToast = useCallback((text: string) => {
    setToasts((current) => [...current, { id: crypto.randomUUID(), text }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  return (
    <HashRouter>
      <AppShell
        data={data}
        toasts={toasts}
        updateAvailable={updateAvailable}
        updateServiceWorker={updateServiceWorker}
        showToast={showToast}
        onRemoveToast={removeToast}
      />
    </HashRouter>
  );
}

function AppShell({ data, toasts, updateAvailable, updateServiceWorker, showToast, onRemoveToast }: { data: WorkData; toasts: Toast[]; updateAvailable: boolean; updateServiceWorker: () => Promise<void>; showToast: ShowToast; onRemoveToast: (id: string) => void }) {
  const location = useLocation();
  const isTodosView = location.pathname.startsWith("/aufgaben");
  const [sidebarPreference, setSidebarPreference] = useState(() => {
    try {
      return window.localStorage.getItem(DASHBOARD_SIDEBAR_COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });
  const sidebarCollapsed = isTodosView && sidebarPreference;
  const sidebarCollapseRef = useRef<HTMLButtonElement>(null);
  const setupMissing = setupMissingItems(data.settings);
  const sidebarRevealRef = useRef<HTMLButtonElement>(null);
  const dueAbsenceCount = computeAbsencePlanning(data).due.length;
  const lastBookedAbsences = data.lastBookedAbsences;

  useEffect(() => {
    if (!lastBookedAbsences?.length) return;
    const labels = lastBookedAbsences.map((absence) => `${ABSENCE_TYPE_LABELS[absence.type]} ${formatShortDayLabel(absence.date)}`);
    showToast(`Laut Planung gebucht: ${labels.join(", ")}`);
  }, [lastBookedAbsences, showToast]);

  function setSidebarCollapsed(collapsed: boolean) {
    setSidebarPreference(collapsed);
    try {
      window.localStorage.setItem(DASHBOARD_SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // The navigation still works when browser storage is unavailable.
    }
    window.setTimeout(() => (collapsed ? sidebarRevealRef.current : sidebarCollapseRef.current)?.focus(), 0);
  }

  return (
    <div className={`app-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <aside id="dashboard-navigation" className="sidebar" aria-label="Hauptnavigation" hidden={sidebarCollapsed}>
        <div className="sidebar-header">
          <Link className="brand" to="/">
            <span className="brand-mark">AD</span>
            <span>
              <strong>Arbeits-Dashboard</strong>
              <small>Lokal und offline</small>
            </span>
          </Link>
          {isTodosView ? <button ref={sidebarCollapseRef} className="sidebar-toggle" type="button" aria-label="Dashboard-Navigation einklappen" aria-controls="dashboard-navigation" aria-expanded="true" title="Dashboard-Menü einklappen" onClick={() => setSidebarCollapsed(true)}><CaretDoubleLeft /></button> : null}
          <AbsenceRequestHint data={data} showToast={showToast} />
        </div>
        <nav className="nav-list">
          {navItems.map((item) => (
            <div key={item.to} className="nav-group">
              <NavLink to={item.to} end={item.to === "/"} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
                <item.icon size={20} weight="duotone" />
                <span>{item.label}</span>
              </NavLink>
              {item.to === "/" ? (
                <NavLink to="/urlaub" className={({ isActive }) => `nav-link nav-link-sub ${isActive ? "active" : ""}`}>
                  <CalendarBlank size={15} weight="duotone" />
                  <span>Urlaub - Jahresplanung</span>
                  {dueAbsenceCount > 0 ? <span className="nav-badge" aria-label={`${dueAbsenceCount} ${dueAbsenceCount === 1 ? "Antrag" : "Anträge"} fällig`}>{dueAbsenceCount}</span> : null}
                </NavLink>
              ) : null}
              {item.to === "/reisekosten" ? (
                <NavLink to="/reisekosten/jahr" className={({ isActive }) => `nav-link nav-link-sub ${isActive ? "active" : ""}`}>
                  <CalendarCheck size={15} weight="duotone" />
                  <span>Reisen - Jahresübersicht</span>
                </NavLink>
              ) : null}
              {item.to === "/punkte" ? (
                <NavLink to="/punkte/jahr" className={({ isActive }) => `nav-link nav-link-sub ${isActive ? "active" : ""}`}>
                  <CalendarCheck size={15} weight="duotone" />
                  <span>Punkte - Jahresübersicht</span>
                </NavLink>
              ) : null}
            </div>
          ))}
        </nav>
        {setupMissing.length ? (
          <Link className="setup-card" to="/einstellungen" state={{ focusSetup: true }}>
            <span className="setup-card-title"><strong>Einrichtung offen</strong><span>{setupMissing.length} offen</span></span>
            <span className="setup-card-text">{setupMissing.join(" und ")} {setupMissing.length === 1 ? "fehlt" : "fehlen"} noch.</span>
          </Link>
        ) : null}
        <div className="privacy-note">
          <Database size={18} />
          <span>Arbeitsdaten bleiben in IndexedDB auf diesem Gerät.</span>
        </div>
      </aside>
      <main className="workspace">
        {sidebarCollapsed ? <button ref={sidebarRevealRef} className="sidebar-reveal" type="button" aria-label={dueAbsenceCount > 0 ? `Dashboard-Navigation ausklappen, ${dueAbsenceCount} ${dueAbsenceCount === 1 ? "Antrag" : "Anträge"} fällig` : "Dashboard-Navigation ausklappen"} aria-controls="dashboard-navigation" aria-expanded="false" title="Dashboard-Menü ausklappen" onClick={() => setSidebarCollapsed(false)}><CaretDoubleRight />{dueAbsenceCount > 0 ? <span className="sidebar-reveal-dot" aria-hidden="true" /> : null}</button> : null}
        {updateAvailable ? <PwaUpdateNotice updateServiceWorker={updateServiceWorker} showToast={showToast} /> : null}
        {data.error ? <Notice tone="danger" title="Datenfehler" text={data.error} /> : null}
        <TripDeadlineAlert trips={data.trips} today={todayKey(data.clock)} />
        <Routes>
          <Route path="/" element={<Dashboard data={data} showToast={showToast} />} />
          <Route path="/urlaub" element={<AbsencePlanningView data={data} showToast={showToast} />} />
          <Route path="/urlaub/:year" element={<AbsencePlanningView data={data} showToast={showToast} />} />
          <Route path="/reisekosten" element={<TripsView data={data} showToast={showToast} />} />
          <Route path="/reisekosten/jahr" element={<TripsYearView data={data} showToast={showToast} />} />
          <Route path="/reisekosten/jahr/:year" element={<TripsYearView data={data} showToast={showToast} />} />
          <Route path="/punkte" element={<AuditPointsView data={data} showToast={showToast} />} />
          <Route path="/punkte/jahr" element={<PointsYearView data={data} showToast={showToast} />} />
          <Route path="/punkte/jahr/:year" element={<PointsYearView data={data} showToast={showToast} />} />
          <Route path="/aufgaben" element={<Navigate to="/aufgaben/heute" replace />} />
          <Route path="/aufgaben/eingang" element={<TodosView data={data} showToast={showToast} />} />
          <Route path="/aufgaben/heute" element={<TodosView data={data} showToast={showToast} />} />
          <Route path="/aufgaben/demnaechst" element={<TodosView data={data} showToast={showToast} />} />
          <Route path="/aufgaben/suche" element={<TodosView data={data} showToast={showToast} />} />
          <Route path="/aufgaben/filter" element={<TodosView data={data} showToast={showToast} />} />
          <Route path="/aufgaben/projekt/:projectId" element={<TodosView data={data} showToast={showToast} />} />
          <Route path="/einstellungen" element={<SettingsView data={data} showToast={showToast} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <ToastStack toasts={toasts} onRemove={onRemoveToast} />
      </main>
    </div>
  );
}

function PwaUpdateNotice({ updateServiceWorker, showToast }: { updateServiceWorker: () => Promise<void>; showToast: ShowToast }) {
  const [isUpdating, setIsUpdating] = useState(false);

  async function applyUpdate() {
    if (isUpdating) return;

    setIsUpdating(true);
    try {
      await updateServiceWorker();
    } catch {
      setIsUpdating(false);
      showToast("Update konnte nicht geladen werden. Bitte erneut versuchen.");
    }
  }

  return (
    <section className="pwa-update-notice" aria-label="App-Update">
      <ArrowClockwise size={20} weight="duotone" aria-hidden="true" />
      <div className="pwa-update-copy">
        <strong>Update verfügbar</strong>
        <p>Eine neue Version ist bereit.</p>
      </div>
      <button className="secondary-button pwa-update-button" type="button" disabled={isUpdating} onClick={() => void applyUpdate()}>
        {isUpdating ? "Update wird geladen …" : "Jetzt aktualisieren"}
      </button>
    </section>
  );
}

type WorkData = ReturnType<typeof useWorkData>;
type ShowToast = (message: string) => void;
type SettingsForm = ReturnType<typeof settingsToForm>;
type SettingsErrors = Partial<Record<keyof SettingsForm, string>>;
type AuditPointCaseForm = ReturnType<typeof auditPointCaseToForm>;

function Dashboard({ data, showToast }: { data: WorkData; showToast: ShowToast }) {
  const settings = data.settings;
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const userSelectedDate = useRef(false);
  const entry = data.entriesByDate.get(selectedDate);
  const [form, setForm] = useState(() => entryToForm(entry, selectedDate, settings));
  const [timeErrors, setTimeErrors] = useState<Partial<Record<"startTime" | "endTime", string>>>({});
  const [breakError, setBreakError] = useState<string | undefined>();
  const [vacationEditValue, setVacationEditValue] = useState<string | null>(null);
  const [vacationEditError, setVacationEditError] = useState<string | undefined>();
  const previewEntry = {
    date: selectedDate,
    startTime: previewTime(form.startTime),
    endTime: previewTime(form.endTime),
    breakMinutes: Number(form.breakMinutes) || 0,
    targetMinutes: Number(form.targetMinutes) || settings?.dailyTargetMinutes || 480
  };
  const day = calculateDay(previewEntry, data.clock);
  const week = calculateWeek(data.timeEntries, selectedDate, data.clock);
  const flexEntries = entriesForFlexBalance(data.timeEntries, todayKey());
  const flex = settings ? calculateFlexBalance(settings.flexStartMinutes ?? 0, flexEntries, data.flexCorrections) : 0;
  const vacation = settings ? calculateVacation(settings.vacationEntitlementMinutes, settings.vacationUsedMinutes, settings.dailyTargetMinutes) : null;
  const requiredConsumption = settings && vacation ? calculateRequiredYearConsumption(vacation.remainingMinutes, flex, settings.flexLimitMinutes) : 0;
  const weeklyTargetMinutes = settings?.weeklyTargetMinutes ?? 2400;
  const weekDeltaToTarget = week.workedMinutes - weeklyTargetMinutes;
  const flexLimitMinutes = settings?.flexLimitMinutes ?? 6000;
  const flexDistanceToLimit = flexLimitMinutes - flex;
  const vacationEntitlementMinutes = vacation?.entitlementMinutes ?? 0;
  const dailyTargetMinutes = settings?.dailyTargetMinutes ?? 480;
  const currentDate = todayKey(data.clock);
  const selectedEntryMissingEnd = isOverdueWeekdayMissingEnd(previewEntry, currentDate);
  const absencePlanning = computeAbsencePlanning(data);
  const absenceSummary = absencePlanning.summary;
  const selectedAbsence = absencePlanning.byDate.get(selectedDate);
  const plannedFlexDays = absenceSummary.flexRequestedDays + absenceSummary.flexPlannedDays;
  const plannedVacationDays = absenceSummary.vacationRequestedDays + absenceSummary.vacationPlannedDays;
  const absenceHeadline = absencePlanHeadline(absenceSummary, dailyTargetMinutes);
  const endTimeError = timeErrors.endTime ?? (selectedEntryMissingEnd ? "Dienstende fehlt. Bitte nachtragen." : undefined);

  useEffect(() => {
    setForm(entryToForm(entry, selectedDate, settings));
    setTimeErrors({});
    setBreakError(undefined);
  }, [entry, selectedDate, settings]);

  useEffect(() => {
    if (data.loading || userSelectedDate.current) return;
    const preferredDate = preferredTimeEntryDate(data.timeEntries, currentDate);
    setSelectedDate(preferredDate);
  }, [currentDate, data.loading, data.timeEntries]);

  function selectDate(date: string) {
    userSelectedDate.current = true;
    setSelectedDate(date);
  }

  async function autoSave(draft: ReturnType<typeof entryToForm>, createWhenEmpty = true) {
    const startTime = timeForSave(draft.startTime, entry?.startTime);
    const endTime = timeForSave(draft.endTime, entry?.endTime);
    if (!entry && !createWhenEmpty && !startTime && !endTime) return;
    await data.saveTimeEntry({
      date: selectedDate,
      startTime,
      endTime,
      breakMinutes: clampNumber(draft.breakMinutes, 0, 720),
      targetMinutes: clampNumber(draft.targetMinutes, 0, 900),
      note: entry?.note ?? ""
    });
  }

  async function handleTimeBlur(field: "startTime" | "endTime", value: string) {
    const normalized = normalizeTimeInput(value);
    if (normalized === null) {
      setTimeErrors((current) => ({ ...current, [field]: "Bitte als HH:MM eingeben, z.B. 07:30." }));
      return;
    }

    const draft = { ...form, [field]: normalized };
    setForm(draft);
    setTimeErrors((current) => ({ ...current, [field]: undefined }));
    await autoSave(draft, normalized !== "");
  }

  async function selectPreferredTime(field: "startTime" | "endTime", value: string) {
    const draft = { ...form, [field]: value };
    setForm(draft);
    setTimeErrors((current) => ({ ...current, [field]: undefined }));
    await autoSave(draft);
  }

  async function handleBreakBlur(value: string) {
    const breakMinutes = parseIntegerInRange(value, 0, 720);
    if (breakMinutes === null) {
      setBreakError("Bitte 0 bis 720 Minuten eingeben.");
      return;
    }

    const normalized = String(breakMinutes);
    const draft = { ...form, breakMinutes: normalized };
    setForm(draft);
    setBreakError(undefined);
    await autoSave(draft);
  }

  async function remove() {
    await data.removeTimeEntry(selectedDate);
    showToast("Zeiteintrag gelöscht.");
  }

  async function saveVacationRemaining() {
    if (vacationEditValue === null || !settings) return;
    const remainingMinutes = parseHoursToMinutes(vacationEditValue);
    const entitlementMinutes = settings.vacationEntitlementMinutes ?? 0;
    if (remainingMinutes === null || remainingMinutes < 0 || remainingMinutes > entitlementMinutes) {
      setVacationEditError(`Bitte 0 bis ${minutesToHourInput(entitlementMinutes)} Stunden eingeben.`);
      return;
    }
    await data.saveSettings({ vacationUsedMinutes: entitlementMinutes - remainingMinutes });
    setVacationEditValue(null);
    setVacationEditError(undefined);
    showToast("Resturlaub gespeichert.");
  }

  async function changeBreakBy(deltaMinutes: number) {
    const currentMinutes = parseIntegerInRange(form.breakMinutes, 0, 720) ?? 0;
    const nextMinutes = Math.min(Math.max(currentMinutes + deltaMinutes, 0), 720);
    const draft = { ...form, breakMinutes: String(nextMinutes) };
    setForm(draft);
    setBreakError(undefined);
    await autoSave(draft, false);
  }

  const isToday = selectedDate === currentDate;
  const nowMinutes = data.clock.getHours() * 60 + data.clock.getMinutes();
  const vacationRemainingMinutes = vacation?.remainingMinutes ?? 0;
  const flexOverLimitMinutes = Math.max(flex - flexLimitMinutes, 0);
  const preferredStartTime = settings?.preferredWorkStartTime ?? null;
  const startPreview = !day.hasStart && preferredStartTime
    ? { startTime: preferredStartTime, endTime: calculateDay({ ...previewEntry, startTime: preferredStartTime, endTime: undefined }, data.clock).targetEndTime ?? null }
    : null;
  const targetEndQuickTimes = !form.endTime.trim() && day.hasStart && day.targetEndTime
    ? [{ value: day.targetEndTime, label: "Soll", ariaLabel: `Soll-Ende ${day.targetEndTime} als Dienstende eintragen` }]
    : [];

  return (
    <section className="page-stack dashboard-page">
      <header className="dashboard-header">
        <div className="dashboard-title">
          <h1>Zeiterfassung</h1>
          <span>{formatLongDateKey(selectedDate)} · KW {isoWeekNumber(selectedDate)}</span>
        </div>
        <div className="dashboard-date-nav">
          <div className="date-stepper">
            <button type="button" className="date-stepper-button" aria-label="Vorheriger Tag" onClick={() => selectDate(addDays(selectedDate, -1))}><CaretLeft size={18} weight="bold" /></button>
            <label className="date-stepper-field">
              <span className="sr-only">Datum</span>
              <input type="date" value={selectedDate} onChange={(event) => { if (event.target.value) selectDate(event.target.value); }} />
            </label>
            <button type="button" className="date-stepper-button" aria-label="Nächster Tag" onClick={() => selectDate(addDays(selectedDate, 1))}><CaretRight size={18} weight="bold" /></button>
          </div>
          <button type="button" className="secondary-button" disabled={isToday} onClick={() => selectDate(currentDate)}>Heute</button>
        </div>
      </header>
      {data.loading ? <SkeletonRows /> : null}
      <section className="dashboard-metrics" aria-label="Kennzahlen">
        <Metric
          title="Woche"
          value={formatMinutes(week.workedMinutes)}
          detail={weekDeltaToTarget >= 0 ? `${formatMinutes(weekDeltaToTarget)} über Soll` : `noch ${formatMinutes(Math.abs(weekDeltaToTarget))} bis Soll`}
          progress={{ value: week.workedMinutes / weeklyTargetMinutes }}
        />
        <Metric
          title="Gleitzeit"
          value={formatSignedMinutes(flex)}
          detail={flexDistanceToLimit >= 0 ? `noch ${formatMinutes(flexDistanceToLimit)} bis Grenze` : `${formatMinutes(Math.abs(flexDistanceToLimit))} über Grenze`}
          tone={settings && flex > settings.flexLimitMinutes ? "warning" : "default"}
          progress={{
            value: flexLimitMinutes > 0 ? flex / flexLimitMinutes : 0,
            overflow: flexLimitMinutes > 0 && flex > flexLimitMinutes ? (flex - flexLimitMinutes) / flexLimitMinutes : 0,
            tone: flex > flexLimitMinutes ? "warning" : "default"
          }}
        >
          {plannedFlexDays > 0 ? (
            <p className={`absence-metric-note${absenceSummary.status === "flex-too-low" ? " is-danger" : ""}`}>
              {plannedFlexDays === 1 ? "1 Gleittag" : `${plannedFlexDays} Gleittage`} geplant · danach <b>{formatSignedMinutes(absenceSummary.flexAfterMinutes)}</b>
            </p>
          ) : null}
        </Metric>
        <Metric
          title="Resturlaub"
          value={vacation ? formatWholeDays(vacation.remainingMinutes, dailyTargetMinutes) : "0 Tage"}
          detail={vacation && vacationEntitlementMinutes > 0 ? `${formatMinutes(vacation.remainingMinutes)} von ${formatMinutes(vacationEntitlementMinutes)}` : "Noch nicht eingerichtet"}
          icon={<CalendarCheck size={18} />}
          editableDetail={vacationEditValue !== null ? (
            <span className="inline-edit">
              <input
                autoFocus
                value={vacationEditValue}
                aria-invalid={Boolean(vacationEditError)}
                onChange={(event) => {
                  setVacationEditError(undefined);
                  setVacationEditValue(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setVacationEditValue(null);
                    setVacationEditError(undefined);
                  }
                  if (event.key === "Enter") void saveVacationRemaining();
                }}
                onBlur={() => void saveVacationRemaining()}
              />
              {vacationEditError ? <small>{vacationEditError}</small> : null}
            </span>
          ) : undefined}
          onDetailDoubleClick={() => {
            if (!vacation || vacationEntitlementMinutes <= 0) return;
            setVacationEditValue(minutesToHourInput(vacation.remainingMinutes));
            setVacationEditError(undefined);
          }}
          progress={{ value: vacationEntitlementMinutes > 0 ? vacationRemainingMinutes / vacationEntitlementMinutes : 0, tone: "vacation" }}
        >
          {plannedVacationDays > 0 ? (
            <p className={`absence-metric-note${absenceSummary.vacationAfterMinutes < 0 ? " is-danger" : ""}`}>
              {daysLabel(plannedVacationDays)} geplant · danach <b>{absenceSummary.vacationAfterMinutes >= 0 ? `${daysLabel(Math.round(absenceSummary.vacationAfterMinutes / dailyTargetMinutes))} übrig` : `${daysLabel(Math.round(-absenceSummary.vacationAfterMinutes / dailyTargetMinutes))} zu viel`}</b>
            </p>
          ) : null}
        </Metric>
        <Metric
          title="Dieses Jahr verbrauchen"
          value={formatDays(requiredConsumption, dailyTargetMinutes)}
          detail={consumptionDetail(vacationRemainingMinutes, flexOverLimitMinutes, dailyTargetMinutes)}
          progressBar={<PlanBar requested={absenceSummary.coveredRequestedMinutes} planned={absenceSummary.coveredPlannedMinutes} total={absenceSummary.neededMinutes} label={absenceHeadline.text} />}
        >
          <p className="absence-metric-note">
            {daysLabel(Math.round(absenceSummary.scheduledMinutes / dailyTargetMinutes))} geplant · <b>{formatDays(absenceSummary.openMinutes, dailyTargetMinutes)} offen</b>
          </p>
          <Link className="metric-footer-link" to="/urlaub">
            <span>Jahresplanung</span>
            <ArrowRight size={15} weight="bold" aria-hidden="true" />
          </Link>
        </Metric>
      </section>
      <div className="dashboard-workflow">
        <form className={`panel day-card${selectedEntryMissingEnd ? " day-card-missing-end" : ""}`} aria-label="Tageserfassung" onSubmit={(event) => event.preventDefault()}>
          <div className="day-card-heading">
            <span className="section-label">{isToday ? "Heute" : formatShortDayLabel(selectedDate)}</span>
            {entry ? <span className="day-card-saved"><Check size={14} weight="bold" />Gespeichert</span> : null}
          </div>
          {selectedAbsence ? <PlannedDayNotice data={data} absence={selectedAbsence} showToast={showToast} /> : null}
          <DaySummary day={day} isToday={isToday} startTime={previewEntry.startTime} targetMinutes={previewEntry.targetMinutes} startPreview={startPreview} />
          <div className="day-card-times">
            <WorkTimeField
              id="work-start-time"
              label="Dienstbeginn"
              value={form.startTime}
              placeholder="07:30"
              error={timeErrors.startTime}
              preferredTime={preferredStartTime}
              reserveQuickRow
              onChange={(value) => setForm({ ...form, startTime: value })}
              onBlur={(value) => void handleTimeBlur("startTime", value)}
              onPreferredTime={(value) => void selectPreferredTime("startTime", value)}
            />
            <WorkTimeField
              id="work-end-time"
              label="Dienstende"
              value={form.endTime}
              placeholder="15:30"
              error={endTimeError}
              preferredTime={settings?.preferredWorkEndTime ?? null}
              extraQuickTimes={targetEndQuickTimes}
              reserveQuickRow
              onChange={(value) => setForm({ ...form, endTime: value })}
              onBlur={(value) => void handleTimeBlur("endTime", value)}
              onPreferredTime={(value) => void selectPreferredTime("endTime", value)}
            />
          </div>
          <div className="day-card-footer">
            <div className="break-stepper">
              <label htmlFor="work-break-minutes">Pause</label>
              <div className="break-stepper-control">
                <button type="button" aria-label="Pause um 5 Minuten verkürzen" onClick={() => void changeBreakBy(-5)} disabled={(parseIntegerInRange(form.breakMinutes, 0, 720) ?? 0) <= 0}><Minus size={16} weight="bold" /></button>
                <input
                  id="work-break-minutes"
                  type="number"
                  min="0"
                  max="720"
                  step="5"
                  value={form.breakMinutes}
                  aria-invalid={Boolean(breakError)}
                  onChange={(event) => {
                    setBreakError(undefined);
                    setForm({ ...form, breakMinutes: event.target.value });
                  }}
                  onBlur={(event) => void handleBreakBlur(event.target.value)}
                />
                <span className="break-stepper-unit" aria-hidden="true">min</span>
                <button type="button" aria-label="Pause um 5 Minuten verlängern" onClick={() => void changeBreakBy(5)}><Plus size={16} weight="bold" /></button>
              </div>
              {breakError ? <small className="field-error">{breakError}</small> : null}
            </div>
            <button className="ghost-danger-button" type="button" onClick={() => void remove()} disabled={!entry}><Trash size={16} />Löschen</button>
          </div>
        </form>
        <WeekTimeline
          week={week}
          selectedDate={selectedDate}
          currentDate={currentDate}
          nowMinutes={nowMinutes}
          weeklyTargetMinutes={weeklyTargetMinutes}
          absencesByDate={absencePlanning.byDate}
          onSelectDate={selectDate}
          onWeekChange={(offsetDays) => selectDate(addDays(selectedDate, offsetDays))}
          onThisWeek={() => selectDate(currentDate)}
        />
      </div>
    </section>
  );
}

export function consumptionDetail(vacationRemainingMinutes: number, flexOverLimitMinutes: number, dailyTargetMinutes: number): string {
  const formatPart = (minutes: number) => {
    const days = minutes / dailyTargetMinutes;
    return Number.isInteger(days) ? daysLabel(days) : formatDays(minutes, dailyTargetMinutes);
  };
  const parts: string[] = [];
  if (vacationRemainingMinutes > 0) parts.push(`${formatPart(vacationRemainingMinutes)} Urlaub`);
  if (flexOverLimitMinutes > 0) parts.push(`${formatMinutes(flexOverLimitMinutes)} Gleitzeit`);
  return parts.length ? parts.join(" + ") : "Nichts mehr offen";
}

function SettingsView({ data, showToast }: { data: WorkData; showToast: ShowToast }) {
  const settings = data.settings;
  const location = useLocation();
  const [importPreview, setImportPreview] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const flexStartRef = useRef<HTMLInputElement>(null);
  const vacationEntitlementRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(() => settingsToForm(settings));
  const [disabledTransportTypes, setDisabledTransportTypes] = useState<TripTransportType[]>(() => settings?.disabledTransportTypes ?? []);
  const [settingsErrors, setSettingsErrors] = useState<SettingsErrors>({});
  const [storageEstimate, setStorageEstimate] = useState<StorageEstimate | null>(null);
  const focusSetup = Boolean((location.state as { focusSetup?: boolean } | null)?.focusSetup);

  useEffect(() => {
    setForm(settingsToForm(settings));
    setDisabledTransportTypes(settings?.disabledTransportTypes ?? []);
    setSettingsErrors({});
  }, [settings]);

  useEffect(() => {
    if (!navigator.storage?.estimate) return;
    void navigator.storage.estimate().then(setStorageEstimate).catch(() => setStorageEstimate(null));
  }, [data.timeEntries.length, data.flexCorrections.length, settings?.updatedAt]);

  const flexStartMissing = settings?.flexStartMinutes === null;
  const vacationEntitlementMissing = settings?.vacationEntitlementMinutes === null;

  useEffect(() => {
    if (!focusSetup || !settings) return;
    const target = flexStartMissing ? flexStartRef.current : vacationEntitlementMissing ? vacationEntitlementRef.current : null;
    target?.focus();
  }, [focusSetup, settings, flexStartMissing, vacationEntitlementMissing]);

  if (!settings) return <SkeletonRows />;

  const savedForm = settingsToForm(settings);
  const savedDisabled = settings.disabledTransportTypes ?? [];
  const changedFields = new Set((Object.keys(form) as Array<keyof SettingsForm>).filter((field) => form[field] !== savedForm[field]));
  const transportChanged = DISABLEABLE_TRANSPORT_TYPES.some((type) => disabledTransportTypes.includes(type) !== savedDisabled.includes(type));
  const dirty = changedFields.size > 0 || transportChanged;

  async function saveSettings() {
    const nextErrors = validateSettingsForm(form);
    setSettingsErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    await data.saveSettings({
      dailyTargetMinutes: clampHoursToMinutes(form.dailyTargetMinutes, 1, 900),
      weeklyTargetMinutes: clampHoursToMinutes(form.weeklyTargetMinutes, 1, 4000),
      flexLimitMinutes: clampHoursToMinutes(form.flexLimitMinutes, 0, 20000),
      flexStartMinutes: form.flexStartMinutes === "" ? null : hoursToMinutes(form.flexStartMinutes),
      preferredWorkStartTime: normalizeTimeInput(form.preferredWorkStartTime) || null,
      preferredWorkEndTime: normalizeTimeInput(form.preferredWorkEndTime) || null,
      vacationEntitlementMinutes: form.vacationEntitlementMinutes === "" ? null : hoursToMinutes(form.vacationEntitlementMinutes),
      vacationUsedMinutes: clampHoursToMinutes(form.vacationUsedMinutes, 0, 20000),
      absenceRequestLeadDays: parseIntegerInRange(form.absenceRequestLeadDays, 1, 90) ?? 14,
      absenceRequestUrgentDays: parseIntegerInRange(form.absenceRequestUrgentDays, 0, 60) ?? 7,
      disabledTransportTypes
    });
    showToast("Einstellungen gespeichert.");
  }

  function discardChanges() {
    setForm(savedForm);
    setDisabledTransportTypes(savedDisabled);
    setSettingsErrors({});
  }

  function updateSettingsField(field: keyof SettingsForm, value: string) {
    setSettingsErrors((current) => ({ ...current, [field]: undefined }));
    setForm((current) => ({ ...current, [field]: value }));
  }

  function normalizeSettingsTimeField(field: "preferredWorkStartTime" | "preferredWorkEndTime", value: string) {
    const normalized = normalizeTimeInput(value);
    if (normalized === null) {
      setSettingsErrors((current) => ({ ...current, [field]: "Bitte als HH:MM eingeben, z.B. 07:30." }));
      return;
    }
    setSettingsErrors((current) => ({ ...current, [field]: undefined }));
    setForm((current) => ({ ...current, [field]: normalized }));
  }

  function toggleTransportType(transportType: TripTransportType, enabled: boolean) {
    setDisabledTransportTypes((current) => (enabled ? current.filter((type) => type !== transportType) : [...current.filter((type) => type !== transportType), transportType]));
  }

  function numberField(field: keyof SettingsForm, label: string, unit: string, options: { step?: string; min?: string; max?: string; placeholder?: string; missing?: boolean; inputRef?: React.Ref<HTMLInputElement> } = {}) {
    const error = settingsErrors[field];
    return (
      <Field label={label} error={error} missing={options.missing} className={changedFields.has(field) ? "is-changed" : ""}>
        <span className="input-with-unit">
          <input
            ref={options.inputRef}
            type="number"
            step={options.step ?? "0.25"}
            min={options.min}
            max={options.max}
            value={form[field]}
            placeholder={options.placeholder}
            aria-invalid={Boolean(error)}
            onChange={(event) => updateSettingsField(field, event.target.value)}
          />
          <span className="input-unit">{unit}</span>
        </span>
      </Field>
    );
  }

  function timeField(field: "preferredWorkStartTime" | "preferredWorkEndTime", label: string, placeholder: string) {
    const error = settingsErrors[field];
    return (
      <Field label={label} error={error} className={changedFields.has(field) ? "is-changed" : ""}>
        <input type="text" inputMode="numeric" placeholder={placeholder} value={form[field]} aria-invalid={Boolean(error)} onChange={(event) => updateSettingsField(field, event.target.value)} onBlur={(event) => normalizeSettingsTimeField(field, event.target.value)} />
      </Field>
    );
  }

  async function handleImport(file: File, replace: boolean) {
    setImportPreview(null);
    const payload = replace ? await importBackup(file) : await inspectBackup(file);
    setImportPreview(`Backup vom ${new Date(payload.manifest.exportedAt).toLocaleString("de-AT")} mit ${payload.data.timeEntries.length} Zeiteinträgen und ${payload.data.flexCorrections.length} Korrekturen.`);
    if (replace) {
      await data.refresh();
      setImportPreview(null);
      showToast("Backup importiert und lokale Daten ersetzt.");
    }
  }

  return (
    <section className="page-stack">
      <Header eyebrow="Einstellungen" title="Lokale Steuerzentrale" />
      <div className="settings-layout">
        <div className="settings-column">
          <section className="settings-column" aria-labelledby="settings-work-title">
            <h2 id="settings-work-title" className="settings-group-title">Arbeitszeit &amp; Saldo</h2>
            <div className="panel form-panel">
              <span className="section-label">Arbeitszeit</span>
              <div className="form-grid">
                {numberField("dailyTargetMinutes", "Sollzeit pro Tag", "Std.")}
                {numberField("weeklyTargetMinutes", "Wochenarbeitszeit", "Std.")}
                {timeField("preferredWorkStartTime", "Schnellwahl Dienstbeginn", "optional, z.B. 07:30")}
                {timeField("preferredWorkEndTime", "Schnellwahl Dienstende", "optional, z.B. 15:30")}
              </div>
            </div>
            <div className="panel form-panel">
              <span className="section-label">Gleitzeit</span>
              <div className="form-grid">
                {numberField("flexLimitMinutes", "Gleitzeitgrenze", "Std.")}
                {numberField("flexStartMinutes", "Gleitzeitstartwert", "Std.", { placeholder: "leer", missing: flexStartMissing, inputRef: flexStartRef })}
              </div>
              <CorrectionsSection data={data} />
            </div>
            <div className="panel form-panel">
              <span className="section-label">Urlaub</span>
              <div className="form-grid">
                {numberField("vacationEntitlementMinutes", "Urlaubsanspruch", "Std.", { placeholder: "leer", missing: vacationEntitlementMissing, inputRef: vacationEntitlementRef })}
                {numberField("vacationUsedMinutes", "Verbrauchter Urlaub", "Std.")}
                {numberField("absenceRequestLeadDays", "Urlaubsantrag erinnern", "Tage vorher", { step: "1", min: "1", max: "90" })}
                {numberField("absenceRequestUrgentDays", "Antrag dringend ab", "Tage vorher", { step: "1", min: "0", max: "60" })}
              </div>
            </div>
          </section>
          <section className="settings-column" aria-labelledby="settings-trips-title">
            <h2 id="settings-trips-title" className="settings-group-title">Reiserechnungen</h2>
            <TripSettingsPanel disabledTransportTypes={disabledTransportTypes} onToggle={toggleTransportType} />
          </section>
          {dirty ? (
            <div className="settings-savebar" role="region" aria-label="Änderungen speichern">
              <span className="settings-savebar-label"><span className="settings-savebar-dot" aria-hidden="true" />Ungespeicherte Änderungen</span>
              <span className="settings-savebar-actions">
                <button className="secondary-button" type="button" onClick={discardChanges}>Verwerfen</button>
                <button className="primary-button" type="button" onClick={() => void saveSettings()}>Einstellungen speichern</button>
              </span>
            </div>
          ) : null}
        </div>
        <section className="settings-column" aria-labelledby="settings-system-title">
          <h2 id="settings-system-title" className="settings-group-title">Daten &amp; System</h2>
          <BackupPanel importRef={importRef} importPreview={importPreview} onPreview={(file) => handleImport(file, false)} onReplace={(file) => handleImport(file, true)} onClearPreview={() => setImportPreview(null)} onDone={showToast} refresh={data.refresh} />
          <SystemStatusPanel data={data} storageEstimate={storageEstimate} />
          <DangerPanel data={data} onDone={showToast} />
        </section>
      </div>
    </section>
  );
}

function TripSettingsPanel({ disabledTransportTypes, onToggle }: { disabledTransportTypes: TripTransportType[]; onToggle: (transportType: TripTransportType, enabled: boolean) => void }) {
  return (
    <div className="panel form-panel">
      <span className="section-label">Fahrtkosten</span>
      <p className="muted">Deaktivierte Fahrtkostenarten stehen bei neuen Reiserechnungen nicht mehr zur Auswahl. Bestehende Reiserechnungen bleiben unverändert.</p>
      <div className="settings-check-list">
        {DISABLEABLE_TRANSPORT_TYPES.map((transportType) => (
          <label key={transportType} className="check-row">
            <input
              type="checkbox"
              checked={isTransportTypeEnabled(transportType, disabledTransportTypes)}
              onChange={(event) => onToggle(transportType, event.target.checked)}
            />
            {TRANSPORT_LABELS[transportType]}
          </label>
        ))}
      </div>
    </div>
  );
}

function SystemStatusPanel({ data, storageEstimate }: { data: WorkData; storageEstimate: StorageEstimate | null }) {
  return (
    <div className="panel status-panel">
      <span className="section-label">Status</span>
      <dl className="detail-list">
        <div><dt>App-Version</dt><dd>{APP_VERSION}</dd></div>
        <div><dt>Speicher</dt><dd>{formatStorageEstimate(storageEstimate)}</dd></div>
        <div><dt>Zeiteinträge</dt><dd>{data.timeEntries.length}</dd></div>
        <div><dt>Gleitzeitkorrekturen</dt><dd>{data.flexCorrections.length}</dd></div>
      </dl>
    </div>
  );
}

function BackupPanel({ importRef, importPreview, onPreview, onReplace, onClearPreview, onDone, refresh }: { importRef: React.RefObject<HTMLInputElement | null>; importPreview: string | null; onPreview: (file: File) => Promise<void>; onReplace: (file: File) => Promise<void>; onClearPreview: () => void; onDone: (message: string) => void; refresh: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  async function handleExport() {
    try {
      setBackupError(null);
      await downloadBackup();
      onDone(`Backup ${backupFileName()} vorbereitet.`);
    } catch (error) {
      setBackupError(errorMessage(error, "Backup konnte nicht exportiert werden."));
    }
  }

  async function handlePreview(selected: File | null) {
    setFile(selected);
    setBackupError(null);
    if (!selected) return;
    try {
      await onPreview(selected);
    } catch (error) {
      setFile(null);
      setBackupError(errorMessage(error, "Backup konnte nicht geprüft werden."));
    }
  }

  async function handleReplace() {
    if (!file || !window.confirm("Dieses Backup ersetzt alle lokalen Daten. Fortfahren?")) return;
    try {
      setBackupError(null);
      await onReplace(file);
      await refresh();
      setFile(null);
    } catch (error) {
      setBackupError(errorMessage(error, "Backup konnte nicht importiert werden."));
    }
  }

  function cancelImport() {
    setFile(null);
    onClearPreview();
  }

  return (
    <div className="panel form-panel">
      <span className="section-label">Backup</span>
      <p className="muted">Exportiert wird eine ZIP-Datei mit Manifest und Daten. Import ersetzt nach Vorschau alle lokalen Daten.</p>
      <div className="button-row">
        <button className="primary-button" onClick={() => void handleExport()}>
          <DownloadSimple size={18} /> Exportieren
        </button>
        <button className="secondary-button" onClick={() => importRef.current?.click()}>
          <UploadSimple size={18} /> Datei wählen
        </button>
      </div>
      <input
        ref={importRef}
        className="hidden-input"
        type="file"
        accept=".zip,application/zip"
        onChange={async (event) => {
          const selected = event.target.files?.[0] ?? null;
          await handlePreview(selected);
          event.target.value = "";
        }}
      />
      {backupError ? <Notice tone="danger" title="Backup-Fehler" text={backupError} /> : null}
      {file && importPreview ? (
        <div className="settings-step" role="region" aria-label="Import-Vorschau">
          <strong>Import-Vorschau</strong>
          <span className="settings-step-file">{file.name}</span>
          <p>{importPreview}</p>
          <div className="button-row">
            <button className="danger-button" type="button" onClick={() => void handleReplace()}>Backup importieren und ersetzen</button>
            <button className="secondary-button" type="button" onClick={cancelImport}>Abbrechen</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CorrectionsSection({ data }: { data: WorkData }) {
  const flexEntries = entriesForFlexBalance(data.timeEntries, todayKey());
  const flex = data.settings ? calculateFlexBalance(data.settings.flexStartMinutes ?? 0, flexEntries, data.flexCorrections) : 0;
  const [form, setForm] = useState({ date: todayKey(), newValueHours: minutesToHourInput(flex), note: "" });
  const [valueError, setValueError] = useState<string | undefined>();
  const newValueMinutes = parseHoursToMinutes(form.newValueHours);
  const diffMinutes = newValueMinutes === null ? 0 : newValueMinutes - flex;

  async function saveCorrection() {
    if (newValueMinutes === null) {
      setValueError("Bitte Stunden eingeben, z.B. 97,34.");
      return;
    }

    setValueError(undefined);
    await data.addCorrection({ date: form.date, oldValueMinutes: flex, newValueMinutes, note: form.note });
    setForm({ date: todayKey(), newValueHours: minutesToHourInput(newValueMinutes), note: "" });
  }

  return (
    <div className="corrections-panel" role="group" aria-labelledby="settings-corrections-title">
      <span id="settings-corrections-title" className="corrections-title">Gleitzeitkorrekturen</span>
      <div className="corrections-saldo"><span>Aktueller Saldo</span><strong>{formatMinutes(flex)}</strong></div>
      <div className="form-grid">
        <Field label="Datum"><input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></Field>
        <Field label="Neuer Gesamtwert" error={valueError}>
          <span className="input-with-unit">
            <input
              type="text"
              inputMode="decimal"
              placeholder="97,34"
              value={form.newValueHours}
              aria-invalid={Boolean(valueError)}
              onChange={(event) => {
                setValueError(undefined);
                setForm({ ...form, newValueHours: event.target.value });
              }}
            />
            <span className="input-unit">Std.</span>
          </span>
        </Field>
      </div>
      <Field label="Grund oder Notiz"><input value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></Field>
      <div className="corrections-actions">
        <button className="secondary-button" type="button" onClick={() => void saveCorrection()}>Korrektur speichern</button>
        {diffMinutes !== 0 ? <span className="corrections-diff">Korrektur {formatSignedMinutes(diffMinutes)}</span> : null}
      </div>
      <div className="correction-list">
        {data.flexCorrections.length === 0 ? <p className="muted">Noch keine Korrekturen.</p> : null}
        {data.flexCorrections.map((correction) => (
          <div key={correction.id} className="correction-row">
            <span>{formatDateKey(correction.date)}</span>
            <span className="correction-value">
              <strong>{formatMinutes(correction.newValueMinutes)}</strong>
              <small>Korrektur {formatSignedMinutes(correction.diffMinutes)}</small>
            </span>
            <button className="icon-button" title="Korrektur löschen" onClick={() => void data.removeCorrection(correction.id)}>Entfernen</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function DangerPanel({ data, onDone }: { data: WorkData; onDone: (message: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");

  function closeConfirm() {
    setConfirming(false);
    setTyped("");
  }

  async function handleWipeData() {
    if (typed !== "LÖSCHEN") return;
    await data.wipeData();
    closeConfirm();
    onDone("Lokale Daten gelöscht.");
  }

  return (
    <div className="panel form-panel danger-panel">
      <span className="section-label">Reset</span>
      <p className="muted">Cache und Service Worker können ohne Datenverlust entfernt werden. Die lokale Datenlöschung ist separat.</p>
      <div className="button-row">
        <button className="secondary-button" onClick={async () => { await resetServiceWorkerAndCaches(); onDone("Cache und Service Worker wurden zurückgesetzt."); window.location.reload(); }}>
          <ArrowClockwise size={18} /> Cache zurücksetzen
        </button>
      </div>
      <div className="locked-delete-box">
        {confirming ? (
          <div className="settings-step is-danger" role="region" aria-label="Lokale Daten löschen">
            <strong>Vorher Backup exportieren.</strong>
            <Field label="Bitte LÖSCHEN eingeben, um die lokale Datenlöschung zu bestätigen.">
              <input value={typed} autoComplete="off" autoFocus onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") closeConfirm(); }} />
            </Field>
            <div className="button-row">
              <button className="danger-button is-solid" type="button" disabled={typed !== "LÖSCHEN"} onClick={() => void handleWipeData()}>Lokale Daten löschen</button>
              <button className="secondary-button" type="button" onClick={closeConfirm}>Abbrechen</button>
            </div>
          </div>
        ) : (
          <button className="danger-button" type="button" aria-expanded="false" onClick={() => setConfirming(true)}>
            <Trash size={18} /> Lokale Daten löschen …
          </button>
        )}
      </div>
    </div>
  );
}

function RoadmapView({ title, icon, items }: { title: string; icon: React.ReactNode; items: string[] }) {
  return (
    <section className="page-stack">
      <Header eyebrow="Roadmap" title={title} />
      <div className="panel roadmap-panel">
        {icon}
        <div>
          <h2>Geplante Funktionen</h2>
          <ul className="roadmap-list">
            {items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}

const POINTS_LIST_VISIBILITY_STORAGE_KEY = "arbeits-dashboard:points-list-visibility";
const defaultPointsListVisibility = {
  audit: true,
  uso: true,
  other: true
};

type PointsListKey = keyof typeof defaultPointsListVisibility;
type PointsListVisibility = Record<PointsListKey, boolean>;

function readPointsListVisibility(): PointsListVisibility {
  try {
    const stored = window.localStorage.getItem(POINTS_LIST_VISIBILITY_STORAGE_KEY);
    if (stored === null) return defaultPointsListVisibility;

    const value: unknown = JSON.parse(stored);
    if (
      typeof value !== "object" ||
      value === null ||
      !("audit" in value) ||
      !("uso" in value) ||
      !("other" in value) ||
      typeof value.audit !== "boolean" ||
      typeof value.uso !== "boolean" ||
      typeof value.other !== "boolean"
    ) {
      return defaultPointsListVisibility;
    }

    return { audit: value.audit, uso: value.uso, other: value.other };
  } catch {
    return defaultPointsListVisibility;
  }
}

function writePointsListVisibility(visibility: PointsListVisibility) {
  try {
    window.localStorage.setItem(POINTS_LIST_VISIBILITY_STORAGE_KEY, JSON.stringify(visibility));
  } catch {
    // The lists remain usable when storage is unavailable or full.
  }
}

interface CollapsiblePointListsProps {
  counts: Record<PointsListKey, number>;
  content: Record<PointsListKey, ReactNode>;
  toolbarStart?: ReactNode;
  panelProps?: React.HTMLAttributes<HTMLDivElement>;
}

interface PointCollapseProps {
  id: string;
  expanded: boolean;
  children: ReactNode;
}

function PointCollapse({ id, expanded, children }: PointCollapseProps) {
  return (
    <div
      id={id}
      className="point-collapse"
      data-expanded={expanded}
      aria-hidden={!expanded}
      inert={!expanded ? true : undefined}
    >
      <div className="point-collapse-content">{children}</div>
    </div>
  );
}

function pointCaseStatusCountLabel(count: number, status: "open" | "completed") {
  if (count === 1) return status === "open" ? "1 offener Fall" : "1 erledigter Fall";
  return `${count} ${status === "open" ? "offene" : "erledigte"} Fälle`;
}

const pointListLabels: Record<PointsListKey, string> = {
  audit: "Betriebsprüfungen",
  uso: "USO-Fälle",
  other: "Sonstige Maßnahmen"
};

const pointFormTabs: { key: PointsListKey; label: string }[] = [
  { key: "audit", label: "Betriebsprüfung" },
  { key: "uso", label: "USO-Fall" },
  { key: "other", label: "Sonstige Maßnahme" }
];

export function CollapsiblePointLists({ counts, content, toolbarStart, panelProps }: CollapsiblePointListsProps) {
  const [visibility, setVisibility] = useState<PointsListVisibility>(readPointsListVisibility);
  const allExpanded = Object.values(visibility).every(Boolean);

  useEffect(() => {
    writePointsListVisibility(visibility);
  }, [visibility]);

  function toggleList(list: PointsListKey) {
    setVisibility((current) => ({ ...current, [list]: !current[list] }));
  }

  function toggleAllLists() {
    const expanded = !allExpanded;
    setVisibility({ audit: expanded, uso: expanded, other: expanded });
  }

  return (
    <div className="points-lists">
      <div className="points-lists-toolbar">
        {toolbarStart}
        <button className="secondary-button points-lists-toggle-all" type="button" onClick={toggleAllLists}>
          {allExpanded ? "Alle einklappen" : "Alle ausklappen"}
        </button>
      </div>
      <div className="points-lists-panels" {...panelProps}>
      {(Object.keys(pointListLabels) as PointsListKey[]).map((list) => {
        const expanded = visibility[list];
        const label = pointListLabels[list];
        const contentId = `points-list-${list}-content`;

        return (
          <section className="panel points-list-panel" key={list}>
            <button
              className="points-list-heading"
              type="button"
              aria-expanded={expanded}
              aria-controls={contentId}
              aria-label={`${label} ${expanded ? "einklappen" : "ausklappen"}`}
              onClick={() => toggleList(list)}
            >
              <span className="section-label">{label}</span>
              <span className="points-list-heading-meta">
                <strong>{counts[list]}</strong>
                <CaretDown className="points-list-caret" size={18} weight="bold" aria-hidden="true" />
              </span>
            </button>
            <PointCollapse id={contentId} expanded={expanded}>
              {content[list]}
            </PointCollapse>
          </section>
        );
      })}
      </div>
    </div>
  );
}

export function AuditPointsView({ data, showToast }: { data: WorkData; showToast: ShowToast }) {
  const [activeForm, setActiveForm] = useState<PointsListKey>("audit");
  const formTabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(() => auditPointCaseToForm());
  const [errors, setErrors] = useState<Partial<Record<keyof AuditPointCaseForm, string>>>({});
  const [usoEditingId, setUsoEditingId] = useState<string | null>(null);
  const [usoForm, setUsoForm] = useState(() => usoCaseToForm());
  const [usoErrors, setUsoErrors] = useState<Partial<Record<keyof ReturnType<typeof usoCaseToForm>, string>>>({});
  const [otherEditingId, setOtherEditingId] = useState<string | null>(null);
  const [otherForm, setOtherForm] = useState(() => otherMeasureToForm());
  const [otherErrors, setOtherErrors] = useState<Partial<Record<keyof ReturnType<typeof otherMeasureToForm>, string>>>({});
  const previewCase = auditPointCaseDraftForPreview(form);
  const previewBreakdown = previewCase ? calculateAuditPointBreakdown(previewCase) : null;
  const sortedAuditCases = [...data.auditPointCases].sort(compareAuditPointCases);
  const sortedUsoCases = [...data.usoCases].sort(compareUsoCases);
  const sortedOtherMeasures = [...data.otherMeasures].sort(compareOtherMeasures);
  const openAuditCases = sortedAuditCases.filter((pointCase) => pointCase.status !== "completed");
  const completedAuditCases = sortedAuditCases.filter((pointCase) => pointCase.status === "completed");
  const openUsoCases = sortedUsoCases.filter((usoCase) => usoCase.status !== "completed");
  const completedUsoCases = sortedUsoCases.filter((usoCase) => usoCase.status === "completed");
  const openOtherMeasures = sortedOtherMeasures.filter((measure) => measure.status !== "completed");
  const completedOtherMeasures = sortedOtherMeasures.filter((measure) => measure.status === "completed");
  const [listTab, setListTab] = useState<"open" | "done">("open");
  const overview = summarizePointCaseOverview(data.auditPointCases, data.usoCases, data.otherMeasures, todayKey().slice(0, 7));

  function handleFormTabKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, tabIndex: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (tabIndex + 1) % pointFormTabs.length;
    if (event.key === "ArrowLeft") nextIndex = (tabIndex - 1 + pointFormTabs.length) % pointFormTabs.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = pointFormTabs.length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    setActiveForm(pointFormTabs[nextIndex].key);
    formTabRefs.current[nextIndex]?.focus();
  }

  function updateField(field: keyof AuditPointCaseForm, value: string | boolean) {
    setForm((current) => field === "submissionMonth" && typeof value === "string"
      ? applyPointSubmissionMonth(current, value)
      : { ...current, [field]: field === "taxNumber" && typeof value === "string" ? formatAuditTaxNumber(value) : value });
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function updateStatus(status: PointFormStatus) {
    setForm((current) => applyPointFormStatus(current, status));
    setErrors((current) => ({ ...current, submissionMonth: undefined }));
  }

  async function saveCase() {
    const validation = validateAuditPointCaseForm(form);
    setErrors(validation.errors);
    if (!validation.valid) {
      showToast("Bitte die markierten Felder prüfen.");
      return;
    }

    await data.saveAuditPointCase({
      id: editingId ?? undefined,
      name: form.name.trim(),
      taxNumber: formatAuditTaxNumber(form.taxNumber),
      firm: form.firm.trim(),
      category: validation.category,
      periodStartYear: validation.periodStartYear,
      periodEndYear: validation.periodEndYear,
      additionalResultCents: validation.additionalResultCents,
      manualPointsTenths: validation.manualPointsTenths,
      manualPointsNote: validation.manualPointsTenths > 0 ? form.manualPointsNote.trim() : "",
      section99: form.section99,
      submissionMonth: form.submissionMonth,
      status: normalizePointFormStatus(form.status)
    });
    setEditingId(null);
    setForm(auditPointCaseToForm());
    showToast("Punkte-Fall gespeichert.");
  }

  function editCase(pointCase: AuditPointCase) {
    setActiveForm("audit");
    setEditingId(pointCase.id);
    setForm(auditPointCaseToForm(pointCase));
    setErrors({});
  }

  async function removeCase(pointCase: AuditPointCase) {
    if (!window.confirm(`Punkte-Fall "${pointCase.name}" löschen?`)) return;
    await data.removeAuditPointCase(pointCase.id);
    if (editingId === pointCase.id) {
      setEditingId(null);
      setForm(auditPointCaseToForm());
    }
    showToast("Punkte-Fall gelöscht.");
  }

  function updateUsoField(field: keyof ReturnType<typeof usoCaseToForm>, value: string) {
    setUsoForm((current) => field === "submissionMonth"
      ? applyPointSubmissionMonth(current, value)
      : { ...current, [field]: value });
    setUsoErrors((current) => ({ ...current, [field]: undefined }));
  }

  function updateUsoStatus(status: PointFormStatus) {
    setUsoForm((current) => applyPointFormStatus(current, status));
    setUsoErrors((current) => ({ ...current, submissionMonth: undefined }));
  }

  async function saveUsoCase() {
    const validation = validateUsoCaseForm(usoForm);
    setUsoErrors(validation.errors);
    if (!validation.valid) {
      showToast("Bitte die markierten USO-Felder prüfen.");
      return;
    }

    await data.saveUsoCase({
      id: usoEditingId ?? undefined,
      title: usoForm.title.trim(),
      manualPointsTenths: validation.manualPointsTenths,
      manualPointsNote: validation.manualPointsTenths > 0 ? usoForm.manualPointsNote.trim() : "",
      submissionMonth: usoForm.submissionMonth,
      status: normalizePointFormStatus(usoForm.status)
    });
    setUsoEditingId(null);
    setUsoForm(usoCaseToForm());
    showToast("USO-Fall gespeichert.");
  }

  function editUsoCase(usoCase: UsoCase) {
    setActiveForm("uso");
    setUsoEditingId(usoCase.id);
    setUsoForm(usoCaseToForm(usoCase));
    setUsoErrors({});
  }

  async function removeUsoCase(usoCase: UsoCase) {
    if (!window.confirm(`USO-Fall "${usoCase.title}" löschen?`)) return;
    await data.removeUsoCase(usoCase.id);
    if (usoEditingId === usoCase.id) {
      setUsoEditingId(null);
      setUsoForm(usoCaseToForm());
    }
    showToast("USO-Fall gelöscht.");
  }

  function updateOtherField(field: keyof ReturnType<typeof otherMeasureToForm>, value: string) {
    setOtherForm((current) => field === "submissionMonth"
      ? applyPointSubmissionMonth(current, value)
      : { ...current, [field]: value });
    setOtherErrors((current) => ({ ...current, [field]: undefined }));
  }

  function updateOtherStatus(status: PointFormStatus) {
    setOtherForm((current) => applyPointFormStatus(current, status));
    setOtherErrors((current) => ({ ...current, submissionMonth: undefined }));
  }

  async function saveOtherMeasure() {
    const validation = validateOtherMeasureForm(otherForm);
    setOtherErrors(validation.errors);
    if (!validation.valid) {
      showToast("Bitte die markierten Sonstige-Felder prüfen.");
      return;
    }

    await data.saveOtherMeasure({
      id: otherEditingId ?? undefined,
      title: otherForm.title.trim(),
      measureType: otherForm.measureType.trim(),
      manualPointsTenths: validation.manualPointsTenths,
      manualPointsNote: validation.manualPointsTenths > 0 ? otherForm.manualPointsNote.trim() : "",
      submissionMonth: otherForm.submissionMonth,
      status: normalizePointFormStatus(otherForm.status)
    });
    setOtherEditingId(null);
    setOtherForm(otherMeasureToForm());
    showToast("Sonstige Maßnahme gespeichert.");
  }

  function editOtherMeasure(measure: OtherMeasure) {
    setActiveForm("other");
    setOtherEditingId(measure.id);
    setOtherForm(otherMeasureToForm(measure));
    setOtherErrors({});
  }

  async function removeOtherMeasure(measure: OtherMeasure) {
    if (!window.confirm(`Sonstige Maßnahme "${measure.title}" löschen?`)) return;
    await data.removeOtherMeasure(measure.id);
    if (otherEditingId === measure.id) {
      setOtherEditingId(null);
      setOtherForm(otherMeasureToForm());
    }
    showToast("Sonstige Maßnahme gelöscht.");
  }

  function pointCaseRowClass(status: string, editing: boolean) {
    return `point-case-row${status === "completed" ? " is-done" : ""}${editing ? " is-editing" : ""}`;
  }

  function renderCaseActions(onEdit: () => void, onRemove: () => void) {
    return (
      <div className="trip-actions point-case-actions">
        <button className="icon-button trip-action-button" type="button" title="Bearbeiten" aria-label="Bearbeiten" onClick={onEdit}>
          <PencilSimple size={17} />
        </button>
        <button className="icon-button trip-action-button danger-icon-button" type="button" title="Löschen" aria-label="Löschen" onClick={onRemove}>
          <Trash size={17} />
        </button>
      </div>
    );
  }

  function renderManualPointsMetric(manualPointsTenths: number | undefined, manualPointsNote: string | undefined) {
    if (!manualPointsTenths) {
      return <div className="point-case-metrics is-empty"><strong>–</strong><small className="sr-only">Keine Zusatzpunkte</small></div>;
    }
    return (
      <div className="point-case-metrics">
        <strong>{formatPointTenths(manualPointsTenths)}</strong>
        <small>Zusatzpunkte</small>
        {manualPointsNote ? <span className="point-case-extra">{manualPointsNote}</span> : null}
      </div>
    );
  }

  function renderMonthGroups<T extends { id: string; submissionMonth: string }>(cases: T[], pointsFor: (pointCase: T) => number, renderRow: (pointCase: T) => ReactNode) {
    if (cases.length === 0) {
      return <p className="muted point-status-empty">{listTab === "open" ? "Keine offenen Fälle." : "Keine erledigten Fälle."}</p>;
    }

    return (
      <div className="point-month-groups">
        {groupPointCasesByMonth(cases, listTab === "open" ? "asc" : "desc", pointsFor).map((group) => {
          const label = group.month ? formatPointMonthLabel(group.month) || group.month : "ohne Abgabemonat";
          return (
            <section key={group.month || "ohne"} className={`point-month-group${group.month ? "" : " is-without-month"}`} aria-label={label}>
              <div className="point-month-heading">
                <strong>{group.month ? null : <Warning size={15} weight="bold" aria-hidden="true" />}{label}</strong>
                {group.pointsTenths > 0 ? <span>{formatPointTenths(group.pointsTenths)} Punkte</span> : null}
              </div>
              <div className="point-case-list">{group.cases.map(renderRow)}</div>
            </section>
          );
        })}
      </div>
    );
  }

  function renderAuditRow(pointCase: AuditPointCase) {
    const manualPointsTenths = pointCase.manualPointsTenths ?? 0;
    return (
      <article key={pointCase.id} className={pointCaseRowClass(pointCase.status, editingId === pointCase.id)}>
        <div className="point-case-data">
          <strong>{pointCase.name}{pointCase.taxNumber ? ` · ${pointCase.taxNumber}` : ""}</strong>
          <span>{pointCase.firm || "Keine Kanzlei"} · {pointCase.category} · {pointCase.periodStartYear}–{pointCase.periodEndYear}</span>
        </div>
        <span className="point-case-result">{formatEuroCents(pointCase.additionalResultCents)}</span>
        <div className="point-case-metrics">
          <strong>{formatPointTenths(pointsForAuditCase(pointCase))}</strong>
          <small>Punkte</small>
          {pointCase.section99 ? <span className="point-case-extra">inkl. §99</span> : null}
          {manualPointsTenths > 0 ? <span className="point-case-extra">+{formatPointTenths(manualPointsTenths)} {pointCase.manualPointsNote || "Zusatzpunkte"}</span> : null}
        </div>
        {renderCaseActions(() => editCase(pointCase), () => void removeCase(pointCase))}
      </article>
    );
  }

  function renderUsoRow(usoCase: UsoCase) {
    return (
      <article key={usoCase.id} className={pointCaseRowClass(usoCase.status, usoEditingId === usoCase.id)}>
        <div className="point-case-data">
          <strong>{usoCase.title}</strong>
          <span>{formatPointMonthLabel(usoCase.submissionMonth) || "Kein Abgabemonat"}</span>
        </div>
        <span className="point-case-result" aria-hidden="true" />
        {renderManualPointsMetric(usoCase.manualPointsTenths, usoCase.manualPointsNote)}
        {renderCaseActions(() => editUsoCase(usoCase), () => void removeUsoCase(usoCase))}
      </article>
    );
  }

  function renderOtherRow(measure: OtherMeasure) {
    return (
      <article key={measure.id} className={pointCaseRowClass(measure.status, otherEditingId === measure.id)}>
        <div className="point-case-data">
          <strong>{measure.title}</strong>
          <span>{measure.measureType} · {formatPointMonthLabel(measure.submissionMonth) || "Kein Abgabemonat"}</span>
        </div>
        <span className="point-case-result" aria-hidden="true" />
        {renderManualPointsMetric(measure.manualPointsTenths, measure.manualPointsNote)}
        {renderCaseActions(() => editOtherMeasure(measure), () => void removeOtherMeasure(measure))}
      </article>
    );
  }

  function renderEditorToolbar(label: string, editingTitle: string | undefined, onNew: () => void) {
    return (
      <div className="form-toolbar points-editor-toolbar">
        <span className="points-editor-title">
          <span className="section-label">{label}</span>
          {editingTitle ? <strong>{editingTitle}</strong> : null}
        </span>
        <button className="secondary-button" type="button" onClick={onNew}>Neu</button>
      </div>
    );
  }

  const listCounts = listTab === "open"
    ? { audit: openAuditCases.length, uso: openUsoCases.length, other: openOtherMeasures.length }
    : { audit: completedAuditCases.length, uso: completedUsoCases.length, other: completedOtherMeasures.length };
  const completedTotal = completedAuditCases.length + completedUsoCases.length + completedOtherMeasures.length;
  const openTotal = openAuditCases.length + openUsoCases.length + openOtherMeasures.length;
  const currentMonthLabel = formatPointMonthLabel(overview.currentMonth.month);
  const withoutMonthDetail = overview.withoutMonth.count === 0
    ? ""
    : `${overview.withoutMonth.title ? `${overview.withoutMonth.title} · ` : ""}${formatPointTenths(overview.withoutMonth.pointsTenths)} Punkte`;
  const yearProgress = overview.year.totalPointsTenths > 0 ? overview.year.completedPointsTenths / overview.year.totalPointsTenths : 0;
  const editingAuditCase = data.auditPointCases.find((pointCase) => pointCase.id === editingId);
  const editingUsoCase = data.usoCases.find((usoCase) => usoCase.id === usoEditingId);
  const editingOtherMeasure = data.otherMeasures.find((measure) => measure.id === otherEditingId);
  const listTabs = (
    <div className="trip-tabs" role="tablist" aria-label="Fälle">
      <button type="button" role="tab" id="points-tab-open" aria-selected={listTab === "open"} aria-controls="points-tabpanel" onClick={() => setListTab("open")}>
        Offene Fälle <span className="trip-tab-count">{openTotal}</span>
      </button>
      <button type="button" role="tab" id="points-tab-done" aria-selected={listTab === "done"} aria-controls="points-tabpanel" onClick={() => setListTab("done")}>
        Erledigte Fälle <span className="trip-tab-count">{completedTotal}</span>
      </button>
    </div>
  );

  return (
    <section className="page-stack dashboard-page points-page">
      <Header eyebrow="Betriebsprüfungen" title="Punkte" />
      <section className="dashboard-metrics points-metrics" aria-label="Kennzahlen">
        <Metric
          title="Offene Fälle"
          value={String(overview.openCount)}
          detail={`${overview.openCounts.audit} ${overview.openCounts.audit === 1 ? "Betriebsprüfung" : "Betriebsprüfungen"} · ${overview.openCounts.uso} USO · ${overview.openCounts.other} Sonstige`}
        />
        <Metric
          title={`Abgabe ${currentMonthLabel}`}
          value={`${formatPointTenths(overview.currentMonth.openPointsTenths)} Punkte`}
          detail={pointCaseStatusCountLabel(overview.currentMonth.openCount, "open")}
        />
        <Metric
          title="Ohne Abgabemonat"
          tone={overview.withoutMonth.count > 0 ? "warning" : "default"}
          value={overview.withoutMonth.count === 1 ? "1 Fall" : `${overview.withoutMonth.count} Fälle`}
          detail={withoutMonthDetail}
        />
        <Metric
          title={`Punkte ${overview.year.year}`}
          value={formatPointTenths(overview.year.totalPointsTenths)}
          progress={{ value: yearProgress }}
          detail={`${formatPointTenths(overview.year.completedPointsTenths)} erledigt · ${formatPointTenths(overview.year.openPointsTenths)} offen`}
        />
      </section>
      <div className="points-workspace">
        <section className="panel points-editor" aria-label="Fall erfassen">
          <div className="points-form-tabs" role="tablist" aria-label="Falltyp auswählen">
            {pointFormTabs.map((tab, tabIndex) => {
              const selected = activeForm === tab.key;
              return (
                <button
                  key={tab.key}
                  ref={(element) => { formTabRefs.current[tabIndex] = element; }}
                  id={`points-form-tab-${tab.key}`}
                  className="points-form-tab"
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`points-form-panel-${tab.key}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveForm(tab.key)}
                  onKeyDown={(event) => handleFormTabKeyDown(event, tabIndex)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          {activeForm === "audit" ? (
            <section className="points-form-stack" id="points-form-panel-audit" role="tabpanel" aria-labelledby="points-form-tab-audit">
              {renderEditorToolbar(editingId ? "Fall bearbeiten" : "Neuer Fall", editingAuditCase?.name, () => {
                setEditingId(null);
                setForm(auditPointCaseToForm());
                setErrors({});
              })}
              <FormSection id="audit-section-details" title="Falldaten" icon={ClipboardText} className="points-editor-section">
                <Field label="Name" className="field-wide" error={errors.name}>
                  <input value={form.name} aria-invalid={Boolean(errors.name)} onChange={(event) => updateField("name", event.target.value)} />
                </Field>
                <Field label="Steuernummer" error={errors.taxNumber}>
                  <input value={form.taxNumber} aria-invalid={Boolean(errors.taxNumber)} onChange={(event) => updateField("taxNumber", event.target.value)} />
                </Field>
                <Field label="Kanzlei">
                  <input value={form.firm} onChange={(event) => updateField("firm", event.target.value)} />
                </Field>
                <Field label="Betriebskategorie" className="field-wide" error={errors.category}>
                  <select value={form.category} aria-invalid={Boolean(errors.category)} onChange={(event) => updateField("category", event.target.value)}>
                    {AUDIT_POINT_CATEGORIES.map((category) => (
                      <option key={category} value={category}>{AUDIT_POINT_CATEGORY_RULES[category].label}</option>
                    ))}
                  </select>
                </Field>
              </FormSection>
              <FormSection id="audit-section-scope" title="Prüfungsumfang" icon={ChartBar} className="points-editor-section">
                <Field label="Zeitraum von" error={errors.periodStartYear}>
                  <input inputMode="numeric" value={form.periodStartYear} aria-invalid={Boolean(errors.periodStartYear)} onChange={(event) => updateField("periodStartYear", event.target.value)} />
                </Field>
                <Field label="Zeitraum bis" error={errors.periodEndYear}>
                  <input inputMode="numeric" value={form.periodEndYear} aria-invalid={Boolean(errors.periodEndYear)} onChange={(event) => updateField("periodEndYear", event.target.value)} />
                </Field>
                <Field label="Mehrergebnis (EUR)" error={errors.additionalResultEuros}>
                  <input inputMode="decimal" placeholder="0,00" value={form.additionalResultEuros} aria-invalid={Boolean(errors.additionalResultEuros)} onChange={(event) => updateField("additionalResultEuros", event.target.value)} />
                </Field>
                <Field label="Zusatzpunkte (manuell)" error={errors.manualPoints}>
                  <input inputMode="decimal" placeholder="0,0" value={form.manualPoints} aria-invalid={Boolean(errors.manualPoints)} onChange={(event) => updateField("manualPoints", event.target.value)} />
                </Field>
                {manualPointsInputIsPositive(form.manualPoints) ? (
                  <Field label="Hinweis zu Zusatzpunkten" className="field-wide">
                    <input placeholder="z. B. COFAG" value={form.manualPointsNote} onChange={(event) => updateField("manualPointsNote", event.target.value)} />
                  </Field>
                ) : null}
                <label className="check-row field-wide"><input type="checkbox" checked={form.section99} onChange={(event) => updateField("section99", event.target.checked)} /> §99-Zuschlag</label>
              </FormSection>
              <FormSection id="audit-section-submission" title="Abgabe & Status" icon={CalendarCheck} className="points-editor-section">
                <Field label="Abgabemonat" error={errors.submissionMonth}>
                  <input type="month" value={form.submissionMonth} aria-invalid={Boolean(errors.submissionMonth)} onChange={(event) => updateField("submissionMonth", event.target.value)} />
                </Field>
                <Field label="Status">
                  <select value={form.status} onChange={(event) => updateStatus(event.target.value as PointFormStatus)}>
                    <option value="in_progress">Offen</option>
                    <option value="completed">Erledigt</option>
                    <option value={COMPLETED_CURRENT_MONTH}>{completedCurrentMonthLabel()}</option>
                  </select>
                </Field>
              </FormSection>
              <AuditPointBreakdownPreview breakdown={previewBreakdown} category={form.category} />
              <div className="points-editor-actions">
                <button className="primary-button" type="button" onClick={() => void saveCase()}>{editingId ? "Änderungen speichern" : "Fall speichern"}</button>
              </div>
            </section>
          ) : null}
          {activeForm === "uso" ? (
            <section className="points-form-stack" id="points-form-panel-uso" role="tabpanel" aria-labelledby="points-form-tab-uso">
              {renderEditorToolbar(usoEditingId ? "USO-Fall bearbeiten" : "Neuer USO-Fall", editingUsoCase?.title, () => {
                setUsoEditingId(null);
                setUsoForm(usoCaseToForm());
                setUsoErrors({});
              })}
              <FormSection id="uso-section-details" title="Falldaten" icon={ClipboardText} className="points-editor-section">
                <Field label="Titel" className="field-wide" error={usoErrors.title}>
                  <input value={usoForm.title} aria-invalid={Boolean(usoErrors.title)} onChange={(event) => updateUsoField("title", event.target.value)} />
                </Field>
                <Field label="Zusatzpunkte (manuell)" className="field-wide" error={usoErrors.manualPoints}>
                  <input inputMode="decimal" placeholder="0,0" value={usoForm.manualPoints} aria-invalid={Boolean(usoErrors.manualPoints)} onChange={(event) => updateUsoField("manualPoints", event.target.value)} />
                </Field>
                {manualPointsInputIsPositive(usoForm.manualPoints) ? (
                  <Field label="Hinweis zu Zusatzpunkten" className="field-wide">
                    <input placeholder="z. B. COFAG" value={usoForm.manualPointsNote} onChange={(event) => updateUsoField("manualPointsNote", event.target.value)} />
                  </Field>
                ) : null}
              </FormSection>
              <FormSection id="uso-section-submission" title="Abgabe & Status" icon={CalendarCheck} className="points-editor-section">
                <Field label="Abgabemonat" error={usoErrors.submissionMonth}>
                  <input type="month" value={usoForm.submissionMonth} aria-invalid={Boolean(usoErrors.submissionMonth)} onChange={(event) => updateUsoField("submissionMonth", event.target.value)} />
                </Field>
                <Field label="Status">
                  <select value={usoForm.status} onChange={(event) => updateUsoStatus(event.target.value as PointFormStatus)}>
                    <option value="in_progress">Offen</option>
                    <option value="completed">Erledigt</option>
                    <option value={COMPLETED_CURRENT_MONTH}>{completedCurrentMonthLabel()}</option>
                  </select>
                </Field>
              </FormSection>
              <div className="points-editor-actions">
                <button className="primary-button" type="button" onClick={() => void saveUsoCase()}>{usoEditingId ? "Änderungen speichern" : "USO-Fall speichern"}</button>
              </div>
            </section>
          ) : null}
          {activeForm === "other" ? (
            <section className="points-form-stack" id="points-form-panel-other" role="tabpanel" aria-labelledby="points-form-tab-other">
              {renderEditorToolbar(otherEditingId ? "Sonstige Maßnahme bearbeiten" : "Neue sonstige Maßnahme", editingOtherMeasure?.title, () => {
                setOtherEditingId(null);
                setOtherForm(otherMeasureToForm());
                setOtherErrors({});
              })}
              <FormSection id="other-section-details" title="Falldaten" icon={ClipboardText} className="points-editor-section">
                <Field label="Titel" className="field-wide" error={otherErrors.title}>
                  <input value={otherForm.title} aria-invalid={Boolean(otherErrors.title)} onChange={(event) => updateOtherField("title", event.target.value)} />
                </Field>
                <Field label="Art" className="field-wide" error={otherErrors.measureType}>
                  <input list="other-measure-types" value={otherForm.measureType} aria-invalid={Boolean(otherErrors.measureType)} onChange={(event) => updateOtherField("measureType", event.target.value)} />
                  <datalist id="other-measure-types">
                    <option value="Registrierkassennachschau" />
                    <option value="CLO-Anfrage" />
                    <option value="Sonstige" />
                  </datalist>
                </Field>
                <Field label="Zusatzpunkte (manuell)" className="field-wide" error={otherErrors.manualPoints}>
                  <input inputMode="decimal" placeholder="0,0" value={otherForm.manualPoints} aria-invalid={Boolean(otherErrors.manualPoints)} onChange={(event) => updateOtherField("manualPoints", event.target.value)} />
                </Field>
                {manualPointsInputIsPositive(otherForm.manualPoints) ? (
                  <Field label="Hinweis zu Zusatzpunkten" className="field-wide">
                    <input placeholder="z. B. COFAG" value={otherForm.manualPointsNote} onChange={(event) => updateOtherField("manualPointsNote", event.target.value)} />
                  </Field>
                ) : null}
              </FormSection>
              <FormSection id="other-section-submission" title="Abgabe & Status" icon={CalendarCheck} className="points-editor-section">
                <Field label="Abgabemonat" error={otherErrors.submissionMonth}>
                  <input type="month" value={otherForm.submissionMonth} aria-invalid={Boolean(otherErrors.submissionMonth)} onChange={(event) => updateOtherField("submissionMonth", event.target.value)} />
                </Field>
                <Field label="Status">
                  <select value={otherForm.status} onChange={(event) => updateOtherStatus(event.target.value as PointFormStatus)}>
                    <option value="in_progress">Offen</option>
                    <option value="completed">Erledigt</option>
                    <option value={COMPLETED_CURRENT_MONTH}>{completedCurrentMonthLabel()}</option>
                  </select>
                </Field>
              </FormSection>
              <div className="points-editor-actions">
                <button className="primary-button" type="button" onClick={() => void saveOtherMeasure()}>{otherEditingId ? "Änderungen speichern" : "Maßnahme speichern"}</button>
              </div>
            </section>
          ) : null}
        </section>
        <div className="points-lists-column">
          <CollapsiblePointLists
            counts={listCounts}
            toolbarStart={listTabs}
            panelProps={{ id: "points-tabpanel", role: "tabpanel", "aria-labelledby": listTab === "open" ? "points-tab-open" : "points-tab-done" }}
            content={{
              audit: renderMonthGroups(listTab === "open" ? openAuditCases : completedAuditCases, pointsForAuditCase, renderAuditRow),
              uso: renderMonthGroups(listTab === "open" ? openUsoCases : completedUsoCases, pointsForUsoCase, renderUsoRow),
              other: renderMonthGroups(listTab === "open" ? openOtherMeasures : completedOtherMeasures, pointsForOtherMeasure, renderOtherRow)
            }}
          />
        </div>
      </div>
    </section>
  );
}

function AuditPointBreakdownPreview({ breakdown, category }: { breakdown: ReturnType<typeof calculateAuditPointBreakdown> | null; category: string }) {
  const value = (tenths: number | undefined) => (breakdown && tenths !== undefined ? formatPointTenths(tenths) : "-");
  const rowClass = (tenths: number | undefined) => (breakdown && tenths === 0 ? "is-zero" : undefined);
  const categoryLabel = isAuditPointCategory(category) ? AUDIT_POINT_CATEGORY_RULES[category].label : category;

  return (
    <section className="points-calc" aria-label="Punkte-Vorschau">
      <h3 className="points-calc-title">Punkte</h3>
      <dl>
        <div><span aria-hidden="true" /><dt>Kategorie {categoryLabel}</dt><dd>{value(breakdown?.categoryTenths)}</dd></div>
        <div><span aria-hidden="true">+</span><dt>Zeitraum{breakdown ? ` · ${breakdown.cappedYears} ${breakdown.cappedYears === 1 ? "Jahr" : "Jahre"}` : ""}</dt><dd>{value(breakdown?.periodTenths)}</dd></div>
        <div className={rowClass(breakdown?.section99Tenths)}><span aria-hidden="true">+</span><dt>§99</dt><dd>{value(breakdown?.section99Tenths)}</dd></div>
        <div className={rowClass(breakdown?.additionalResultTenths)}><span aria-hidden="true">+</span><dt>Mehrergebnis</dt><dd>{value(breakdown?.additionalResultTenths)}</dd></div>
        <div className={rowClass(breakdown?.manualPointsTenths)}><span aria-hidden="true">+</span><dt>Zusatzpunkte (manuell)</dt><dd>{value(breakdown?.manualPointsTenths)}</dd></div>
        <div className="points-calc-total"><span aria-hidden="true">=</span><dt>Gesamt</dt><dd>{value(breakdown?.totalTenths)}</dd></div>
      </dl>
    </section>
  );
}

const POINT_YEAR_TABS: { id: PointYearTab; label: string }[] = [
  { id: "points", label: "Punkte" },
  { id: "uso", label: "USO" },
  { id: "other", label: "Sonstige Maßnahmen" }
];

export function PointsYearView({ data, showToast }: { data: WorkData; showToast: ShowToast }) {
  const navigate = useNavigate();
  const params = useParams();
  const year = yearFromUrlParam(params.year);
  const yearOptions = pointYearOptions(data.auditPointCases, data.usoCases, data.otherMeasures, currentYear(), year);
  const yearIndex = yearOptions.indexOf(year);
  const previousYear = yearIndex >= 0 ? yearOptions[yearIndex + 1] : undefined;
  const nextYear = yearIndex > 0 ? yearOptions[yearIndex - 1] : undefined;
  const currentMonth = todayKey().slice(0, 7);
  const auditGoal = data.auditPointGoals.find((goal) => goal.year === year);
  const usoGoal = data.usoGoals.find((goal) => goal.year === year);
  const usoTarget = usoTargetForYear(data.usoGoals, year);
  const summaries: Record<PointYearTab, PointYearSummary> = {
    points: summarizePointYear(buildPointYearCases("points", data.auditPointCases, data.usoCases, data.otherMeasures), year, auditGoal?.targetPointsTenths ?? null, currentMonth),
    uso: summarizePointYear(buildPointYearCases("uso", data.auditPointCases, data.usoCases, data.otherMeasures), year, usoTarget, currentMonth),
    other: summarizePointYear(buildPointYearCases("other", data.auditPointCases, data.usoCases, data.otherMeasures), year, null, currentMonth)
  };
  const otherTypeBreakdown = buildOtherMeasureTypeBreakdown(data.otherMeasures, year);
  const maxTypeCount = Math.max(1, ...otherTypeBreakdown.map((item) => item.totalCount));
  const [tab, setTab] = useState<PointYearTab>("points");
  const [goalEditing, setGoalEditing] = useState<"audit" | "uso" | null>(null);
  const [auditGoalInput, setAuditGoalInput] = useState("");
  const [usoGoalInput, setUsoGoalInput] = useState("");
  const [exporting, setExporting] = useState(false);
  const activeSummary = summaries[tab];
  const formatValue = tab === "points" ? formatPointTenths : (value: number) => String(value);
  const activeHasCases = pointYearHasCases(activeSummary);

  useEffect(() => {
    setAuditGoalInput(auditGoal ? formatPointInput(auditGoal.targetPointsTenths) : "");
  }, [auditGoal, year]);

  useEffect(() => {
    setUsoGoalInput(String(usoTargetForYear(data.usoGoals, year)));
  }, [data.usoGoals, year]);

  useEffect(() => {
    setGoalEditing(null);
  }, [year]);

  async function saveAuditGoal() {
    const targetPointsTenths = parsePointTenthsInput(auditGoalInput);
    if (targetPointsTenths === null) {
      showToast("Bitte ein gültiges BP-Jahresziel eingeben.");
      return;
    }
    await data.saveAuditPointGoal({ id: auditGoal?.id, year, targetPointsTenths });
    setGoalEditing(null);
    showToast("BP-Jahresziel gespeichert.");
  }

  async function saveUsoGoal() {
    const targetCount = parseUsoTargetInput(usoGoalInput);
    if (targetCount === null) {
      showToast("Bitte ein gültiges USO-Jahresziel eingeben.");
      return;
    }
    await data.saveUsoGoal({ id: usoGoal?.id, year, targetCount });
    setGoalEditing(null);
    showToast("USO-Jahresziel gespeichert.");
  }

  function cancelGoalEdit() {
    setAuditGoalInput(auditGoal ? formatPointInput(auditGoal.targetPointsTenths) : "");
    setUsoGoalInput(String(usoTarget));
    setGoalEditing(null);
  }

  async function exportYear() {
    if (exporting) return;
    setExporting(true);
    try {
      await downloadPointsYearWorkbook({
        year,
        exportedAt: new Date(),
        auditPointCases: data.auditPointCases,
        auditPointGoals: data.auditPointGoals,
        usoCases: data.usoCases,
        usoGoals: data.usoGoals,
        otherMeasures: data.otherMeasures
      });
      showToast("Excel-Datei wurde exportiert.");
    } catch {
      showToast("Excel-Datei konnte nicht erstellt werden.");
    } finally {
      setExporting(false);
    }
  }

  function goalDetail(summary: PointYearSummary, format: (value: number) => string) {
    const parts = [`${format(summary.openValue)} offen`];
    if (summary.currentTarget) parts.push(`Soll ${formatMonthName(summary.currentTarget.month)} ${format(summary.currentTarget.value)}`);
    return parts.join(" · ");
  }

  function renderGoal(kind: "audit" | "uso") {
    const label = kind === "audit" ? "Jahresziel BP" : "Jahresziel USO";
    const value = kind === "audit" ? auditGoalInput : usoGoalInput;
    const setValue = kind === "audit" ? setAuditGoalInput : setUsoGoalInput;
    const display = kind === "audit" ? (auditGoal ? formatPointTenths(auditGoal.targetPointsTenths) : "-") : String(usoTarget);
    if (goalEditing === kind) {
      return (
        <form className="year-limit-inline" onSubmit={(event) => { event.preventDefault(); void (kind === "audit" ? saveAuditGoal() : saveUsoGoal()); }}>
          <label htmlFor={`points-goal-${kind}`}>{label} {year}</label>
          <div className="year-limit-inline-row">
            <input
              id={`points-goal-${kind}`}
              inputMode={kind === "audit" ? "decimal" : "numeric"}
              placeholder={kind === "audit" ? "0" : "8"}
              value={value}
              autoFocus
              onKeyDown={(event) => { if (event.key === "Escape") cancelGoalEdit(); }}
              onChange={(event) => setValue(event.target.value)}
            />
            <button className="primary-button" type="submit">Speichern</button>
          </div>
          <button className="link-button year-limit-cancel" type="button" onClick={cancelGoalEdit}>Abbrechen</button>
        </form>
      );
    }
    return (
      <div className="year-limit-summary">
        <span>{label} {year}: {display}</span>
        <button className="link-button" type="button" aria-label={`${label} ${year} ändern`} onClick={() => setGoalEditing(kind)}>Ändern</button>
      </div>
    );
  }

  const points = summaries.points;
  const uso = summaries.uso;
  const other = summaries.other;
  const otherTotal = other.completedValue + other.openValue;

  return (
    <section className="page-stack dashboard-page points-year-page">
      <header className="dashboard-header">
        <div className="trips-title">
          <span className="section-label">Punkte</span>
          <h1>Jahresübersicht</h1>
        </div>
        <div className="trips-header-actions">
          <button className="secondary-button" type="button" disabled={exporting} onClick={() => void exportYear()}>
            <DownloadSimple size={17} aria-hidden="true" /> {exporting ? "Excel wird erstellt …" : "Excel exportieren"}
          </button>
          <div className="year-stepper" role="group" aria-label="Jahr wählen">
            <button className="icon-button" type="button" title="Vorjahr" aria-label="Vorjahr" disabled={previousYear === undefined} onClick={() => { if (previousYear !== undefined) navigate(`/punkte/jahr/${previousYear}`); }}>
              <CaretLeft size={17} aria-hidden="true" />
            </button>
            <label className="year-stepper-select">
              <span>Jahr</span>
              <select value={year} onChange={(event) => navigate(`/punkte/jahr/${event.target.value}`)}>
                {yearOptions.map((optionYear) => (
                  <option key={optionYear} value={optionYear}>{optionYear}</option>
                ))}
              </select>
            </label>
            <button className="icon-button" type="button" title="Folgejahr" aria-label="Folgejahr" disabled={nextYear === undefined} onClick={() => { if (nextYear !== undefined) navigate(`/punkte/jahr/${nextYear}`); }}>
              <CaretRight size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <section className="dashboard-metrics points-year-metrics" aria-label="Kennzahlen">
        <Metric
          title={`Punkte ${year}`}
          value={formatPointTenths(points.completedValue)}
          detail={goalDetail(points, formatPointTenths)}
          progress={{ value: points.goal ? points.completedValue / points.goal : 0 }}
        >
          {renderGoal("audit")}
        </Metric>
        <Metric
          title={`USO ${year}`}
          value={String(uso.completedValue)}
          detail={goalDetail(uso, String)}
          progress={{ value: uso.goal ? uso.completedValue / uso.goal : 0 }}
        >
          {renderGoal("uso")}
        </Metric>
        <Metric
          title={`Sonstige Maßnahmen ${year}`}
          value={String(other.completedValue)}
          detail={`${other.openValue} offen · ${otherTotal} gesamt`}
          progress={{ value: otherTotal > 0 ? other.completedValue / otherTotal : 0 }}
        />
      </section>

      <div className="points-year-workspace">
        <section className="panel points-year-main" aria-label="Monate">
          <div className="points-year-toolbar">
            <div className="trip-tabs" role="tablist" aria-label="Bereich">
              {POINT_YEAR_TABS.map((option) => (
                <button
                  key={option.id}
                  id={`points-year-tab-${option.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === option.id}
                  aria-controls="points-year-tabpanel"
                  tabIndex={tab === option.id ? 0 : -1}
                  onClick={() => setTab(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {activeHasCases || activeSummary.goal !== null ? (
              <div className="points-year-legend" aria-hidden="true">
                {activeHasCases ? <span><i className="is-stand" />Stand</span> : null}
                {activeHasCases && activeSummary.series.projection.some((value) => value !== null) ? <span><i className="is-projection" />inkl. offene Fälle</span> : null}
                {activeSummary.goal !== null ? <span><i className="is-target" />Soll</span> : null}
              </div>
            ) : null}
          </div>
          <div id="points-year-tabpanel" role="tabpanel" aria-labelledby={`points-year-tab-${tab}`} className="points-year-tabpanel">
            {activeHasCases || activeSummary.goal !== null ? <PointsYearChart summary={activeSummary} formatValue={formatValue} currentMonth={currentMonth} showValues={activeHasCases} /> : null}
            {activeHasCases ? <PointsYearRemainder summary={activeSummary} formatValue={formatValue} showCaseValues={tab === "points"} /> : <p className="muted points-year-empty">Keine Fälle in diesem Jahr.</p>}
          </div>
        </section>

        <section className="panel points-year-types" aria-labelledby="points-year-types-heading">
          <span id="points-year-types-heading" className="section-label">Sonstige Maßnahmen nach Art</span>
          {otherTypeBreakdown.length === 0 ? <p className="muted">Keine sonstigen Maßnahmen in diesem Jahr.</p> : null}
          {otherTypeBreakdown.length > 0 ? (
            <ul className="points-year-type-list">
              {otherTypeBreakdown.map((item) => (
                <li key={item.measureType}>
                  <div className="points-year-type-head">
                    <strong>{item.measureType}</strong>
                    <span>{[item.completedCount > 0 ? `${item.completedCount} erledigt` : "", item.openCount > 0 ? `${item.openCount} offen` : ""].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="points-year-bar" aria-hidden="true">
                    {item.completedCount > 0 ? <span className="is-done" style={{ width: `${(item.completedCount / maxTypeCount) * 100}%` }} /> : null}
                    {item.openCount > 0 ? <span className="is-open" style={{ width: `${(item.openCount / maxTypeCount) * 100}%` }} /> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </section>
  );
}

const CHART_WIDTH = 740;
const CHART_HEIGHT = 200;
const CHART_LEFT = 44;
const CHART_RIGHT = 700;
const CHART_TOP = 20;
const CHART_BOTTOM = 170;
const SHORT_MONTH_NAMES = ["Jän", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

function pointYearHasCases(summary: PointYearSummary): boolean {
  const { past, months, withoutMonth } = summary.remainder;
  return Boolean(withoutMonth) || months.some((month) => month.openCases.length > 0 || month.completedCases.length > 0) || Boolean(past && past.months.length > 0);
}

function PointsYearChart({ summary, formatValue, currentMonth, showValues }: { summary: PointYearSummary; formatValue: (value: number) => string; currentMonth: string; showValues: boolean }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const emptySeries = Array.from({ length: 12 }, () => null);
  const stand = showValues ? summary.series.stand : emptySeries;
  const projection = showValues ? summary.series.projection : emptySeries;
  const { target } = summary.series;
  const highest = Math.max(0, ...[...stand, ...projection, ...target].map((value) => value ?? 0));
  const scale = niceAxisScale(highest, formatValue === formatPointTenths ? 10 : 1);
  const step = (CHART_RIGHT - CHART_LEFT) / 11;
  const x = (index: number) => CHART_LEFT + index * step;
  const y = (value: number) => CHART_BOTTOM - (value / scale.max) * (CHART_BOTTOM - CHART_TOP);
  const ticks = Array.from({ length: Math.round(scale.max / scale.step) + 1 }, (_, index) => index * scale.step);
  const points = (values: (number | null)[]) => values.flatMap((value, index) => (value === null ? [] : [`${x(index).toFixed(1)},${y(value).toFixed(1)}`])).join(" ");
  const standPoints = points(stand);
  const projectionPoints = points(projection);
  const targetPoints = points(target);
  const lastStandIndex = stand.reduce<number>((last, value, index) => (value === null ? last : index), -1);
  const lastProjectionIndex = projection.reduce<number>((last, value, index) => (value === null ? last : index), -1);
  const currentIndex = currentMonth.startsWith(`${summary.year}-`) ? Number(currentMonth.slice(5, 7)) - 1 : -1;
  const lastStandValue = lastStandIndex >= 0 ? stand[lastStandIndex] : null;
  const lastProjectionValue = lastProjectionIndex >= 0 ? projection[lastProjectionIndex] : null;
  const lastTargetValue = target[11];
  const description = [
    lastStandValue !== null ? `Stand ${formatMonthName(`${summary.year}-${String(lastStandIndex + 1).padStart(2, "0")}`)} ${formatValue(lastStandValue)}` : "",
    lastProjectionValue !== null ? `inklusive offener Fälle ${formatValue(lastProjectionValue)}` : "",
    lastTargetValue !== null ? `Soll Dezember ${formatValue(lastTargetValue)}` : ""
  ].filter(Boolean).join(", ");
  const tooltip = hovered === null ? null : {
    month: formatMonthName(`${summary.year}-${String(hovered + 1).padStart(2, "0")}`),
    lines: [
      stand[hovered] !== null ? `Stand ${formatValue(stand[hovered] ?? 0)}` : "",
      projection[hovered] !== null && hovered !== lastStandIndex ? `inkl. offene Fälle ${formatValue(projection[hovered] ?? 0)}` : "",
      target[hovered] !== null ? `Soll ${formatValue(target[hovered] ?? 0)}` : ""
    ].filter(Boolean)
  };
  const tooltipWidth = 150;
  const tooltipX = hovered === null ? 0 : Math.min(Math.max(x(hovered) - tooltipWidth / 2, CHART_LEFT), CHART_WIDTH - tooltipWidth - 4);
  const endLabels = [
    lastTargetValue !== null && lastTargetValue !== undefined ? { key: "target", value: lastTargetValue, y: y(lastTargetValue), className: "is-target" } : null,
    lastProjectionIndex === 11 && lastProjectionValue !== null ? { key: "projection", value: lastProjectionValue, y: y(lastProjectionValue), className: "is-projection" } : null
  ].filter((label): label is { key: string; value: number; y: number; className: string } => label !== null).sort((left, right) => left.y - right.y);
  for (let index = 1; index < endLabels.length; index += 1) {
    if (endLabels[index].y - endLabels[index - 1].y < 14) endLabels[index].y = endLabels[index - 1].y + 14;
  }

  return (
    <svg className="points-year-chart" viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} role="img" aria-label={description ? `Verlauf ${summary.year}: ${description}` : `Verlauf ${summary.year}: keine Werte`} onMouseLeave={() => setHovered(null)}>
      {currentIndex >= 0 ? <rect className="points-year-chart-current" x={x(currentIndex) - step / 2 + 2} y={CHART_TOP - 4} width={step - 4} height={CHART_BOTTOM - CHART_TOP + 8} rx={6} /> : null}
      {ticks.map((tick) => (
        <g key={tick}>
          <line className="points-year-chart-grid" x1={CHART_LEFT} x2={CHART_RIGHT} y1={y(tick)} y2={y(tick)} />
          <text className="points-year-chart-axis" x={CHART_LEFT - 8} y={y(tick) + 4} textAnchor="end">{formatValue(tick)}</text>
        </g>
      ))}
      {lastStandIndex >= 0 ? <polygon className="points-year-chart-area" points={`${standPoints} ${x(lastStandIndex).toFixed(1)},${CHART_BOTTOM} ${x(0).toFixed(1)},${CHART_BOTTOM}`} /> : null}
      {targetPoints ? <polyline className="points-year-chart-target" points={targetPoints} /> : null}
      {projectionPoints ? <polyline className="points-year-chart-projection" points={projectionPoints} /> : null}
      {standPoints ? <polyline className="points-year-chart-stand" points={standPoints} /> : null}
      {lastStandValue !== null ? (
        <>
          <circle className="points-year-chart-dot" cx={x(lastStandIndex)} cy={y(lastStandValue)} r={4.5} />
          <text className="points-year-chart-value is-stand" x={x(lastStandIndex) - 6} y={y(lastStandValue) > CHART_BOTTOM - 28 ? y(lastStandValue) - 10 : y(lastStandValue) + 20} textAnchor="end">{formatValue(lastStandValue)}</text>
        </>
      ) : null}
      {lastProjectionIndex === 11 && lastProjectionValue !== null ? <circle className="points-year-chart-dot is-projection" cx={x(11)} cy={y(lastProjectionValue)} r={4} /> : null}
      {endLabels.map((label) => (
        <text key={label.key} className={`points-year-chart-value ${label.className}`} x={CHART_RIGHT + 8} y={label.y + 4}>{formatValue(label.value)}</text>
      ))}
      {SHORT_MONTH_NAMES.map((name, index) => (
        <text key={name} className={`points-year-chart-month${index === currentIndex ? " is-current" : ""}`} x={x(index)} y={CHART_HEIGHT - 6} textAnchor="middle">{name}</text>
      ))}
      {hovered !== null ? <line className="points-year-chart-crosshair" x1={x(hovered)} x2={x(hovered)} y1={CHART_TOP} y2={CHART_BOTTOM} /> : null}
      {SHORT_MONTH_NAMES.map((name, index) => (
        <rect key={`hit-${name}`} className="points-year-chart-hit" x={x(index) - step / 2} y={0} width={step} height={CHART_HEIGHT} onMouseEnter={() => setHovered(index)} />
      ))}
      {tooltip && tooltip.lines.length > 0 ? (
        <g className="points-year-chart-tooltip" pointerEvents="none">
          <rect x={tooltipX} y={CHART_TOP} width={tooltipWidth} height={22 + tooltip.lines.length * 15} rx={6} />
          <text x={tooltipX + 10} y={CHART_TOP + 16} className="is-month">{tooltip.month}</text>
          {tooltip.lines.map((line, index) => (
            <text key={line} x={tooltipX + 10} y={CHART_TOP + 32 + index * 15}>{line}</text>
          ))}
        </g>
      ) : null}
    </svg>
  );
}

function pointYearMonthValueLabel(month: { completedValue: number; openValue: number; completedCases: unknown[]; openCases: unknown[] }, formatValue: (value: number) => string): string {
  const parts = [];
  if (month.completedCases.length > 0) parts.push(`${formatValue(month.completedValue)} erledigt`);
  if (month.openCases.length > 0) parts.push(`${formatValue(month.openValue)} offen`);
  return parts.length > 0 ? parts.join(" · ") : "–";
}

function PointsYearCaseList({ cases, formatValue, showValues }: { cases: PointYearCase[]; formatValue: (value: number) => string; showValues: boolean }) {
  if (cases.length === 0) return null;
  return (
    <ul className="point-year-cases">
      {cases.map((pointCase) => (
        <li key={`${pointCase.kind}-${pointCase.id}`}>
          <span>{pointCase.title}{pointCase.detail ? <small>{pointCase.detail}</small> : null}</span>
          {showValues ? <b className={pointCase.value === 0 ? "is-empty" : undefined}>{pointCase.value === 0 ? "–" : formatValue(pointCase.value)}</b> : null}
        </li>
      ))}
    </ul>
  );
}

function PointsYearRemainder({ summary, formatValue, showCaseValues }: { summary: PointYearSummary; formatValue: (value: number) => string; showCaseValues: boolean }) {
  const [pastOpen, setPastOpen] = useState(false);
  const { past, months, withoutMonth } = summary.remainder;
  const { calc } = summary;
  const calcRow = (sign: string, label: string, value: number, className?: string) => (
    <div className={className}><span aria-hidden="true">{sign}</span><dt>{label}</dt><dd>{formatValue(value)}</dd></div>
  );

  return (
    <div className="points-year-rest">
      <div className="point-year-months">
        {past ? (
          <section className="point-year-month is-past" aria-label={past.label}>
            <div className="point-year-month-head">
              <button className="point-year-past-toggle" type="button" aria-expanded={pastOpen} onClick={() => setPastOpen((open) => !open)}>
                {pastOpen ? <CaretDown size={15} aria-hidden="true" /> : <CaretRight size={15} aria-hidden="true" />}
                {past.label}
              </button>
              <span><b>{formatValue(past.completedValue)}</b> erledigt</span>
            </div>
            {pastOpen ? (
              past.months.length > 0 ? (
                <ul className="point-year-cases">
                  {past.months.map((month) => (
                    <li key={month.month}>
                      <span>{formatMonthName(month.month)}<small>{month.completedCases.map((pointCase) => pointCase.title).join(", ")}</small></span>
                      {showCaseValues ? <b className={month.completedValue === 0 ? "is-empty" : undefined}>{month.completedValue === 0 ? "–" : formatValue(month.completedValue)}</b> : <b>{formatValue(month.completedValue)}</b>}
                    </li>
                  ))}
                </ul>
              ) : <p className="point-year-empty">Keine erledigten Fälle.</p>
            ) : null}
          </section>
        ) : null}
        {months.map((month) => {
          const label = formatPointMonthLabel(month.month);
          return (
            <section key={month.month} className={`point-year-month${month.current ? " is-current" : ""}`} aria-label={label}>
              <div className="point-year-month-head">
                <strong>{formatMonthName(month.month)}</strong>
                <span>{pointYearMonthValueLabel(month, formatValue)}</span>
              </div>
              <PointsYearCaseList cases={month.openCases} formatValue={formatValue} showValues={showCaseValues} />
            </section>
          );
        })}
        {withoutMonth ? (
          <section className="point-year-month is-without-month" aria-label="ohne Abgabemonat">
            <div className="point-year-month-head">
              <strong><Warning size={15} weight="bold" aria-hidden="true" />ohne Abgabemonat</strong>
              <span><b>{formatValue(withoutMonth.openValue)}</b> offen</span>
            </div>
            <PointsYearCaseList cases={withoutMonth.cases} formatValue={formatValue} showValues={showCaseValues} />
          </section>
        ) : null}
        {!past && months.length === 0 && !withoutMonth ? <p className="muted">Keine Fälle in diesem Jahr.</p> : null}
      </div>
      <div className="points-calc points-year-calc">
        <dl aria-label="Rechnung">
          {calcRow("", "erledigt", calc.completedValue)}
          {calcRow("+", "offen", calc.openValue, calc.openValue === 0 ? "is-zero" : undefined)}
          {calc.withoutMonthValue !== null ? calcRow("+", "ohne Abgabemonat", calc.withoutMonthValue, "is-without-month") : null}
          {calcRow("=", calc.goal === null ? "gesamt" : "möglich", calc.possibleValue, "points-calc-total")}
          {calc.goal !== null ? calcRow("", "Jahresziel", calc.goal) : null}
          {calc.difference !== null ? calcRow("", calc.difference >= 0 ? "über Jahresziel" : "fehlt", Math.abs(calc.difference), calc.difference >= 0 ? "is-reached" : "is-missing") : null}
        </dl>
      </div>
    </div>
  );
}

function TripsView({ data, showToast }: { data: WorkData; showToast: ShowToast }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(() => tripToForm());
  const [tripDateError, setTripDateError] = useState<string | undefined>();
  const [tripTimeErrors, setTripTimeErrors] = useState<Partial<Record<"startTime" | "endTime", string>>>({});
  const [openTripsDialogOpen, setOpenTripsDialogOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<TripFile | null>(null);
  const [destinationPickerOpen, setDestinationPickerOpen] = useState(false);
  const [municipalityPickerOpen, setMunicipalityPickerOpen] = useState(false);
  const [hoveredEvidenceZone, setHoveredEvidenceZone] = useState<TripEvidenceZone | null>(null);
  const [focusedEvidenceZone, setFocusedEvidenceZone] = useState<TripEvidenceZone | null>(null);
  const hoveredEvidenceZoneRef = useRef<TripEvidenceZone | null>(null);
  const focusedEvidenceZoneRef = useRef<TripEvidenceZone | null>(null);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [municipalityError, setMunicipalityError] = useState<string | null>(null);
  const [originEditing, setOriginEditing] = useState(false);
  const [tripListTab, setTripListTab] = useState<"open" | "done">("open");
  const latestTripDraft = useRef({ form, editingId });
  const saveTripRef = useRef(data.saveTrip);
  const saveDestinationRef = useRef(data.saveDestination);
  const savedDestinationsRef = useRef(data.savedDestinations);
  const municipalitiesRef = useRef(municipalities);
  const editingTrip = editingId ? data.trips.find((trip) => trip.id === editingId) : undefined;
  const previewStartTime = previewTime(form.startTime) ?? "";
  const previewEndTime = previewTime(form.endTime) ?? "";
  const previewDurationMinutes = calculateTripDurationMinutes(previewStartTime, previewEndTime);
  const previewDate = isValidDateKey(form.date) ? form.date : todayKey();
  const previewYear = Number(previewDate.slice(0, 4));
  const publicTransportTaxFreeYearLimitCents = publicTransportTaxFreeYearLimitForYear(data.settings, previewYear);
  const previewTripCosts = {
    transportType: form.transportType,
    oneWayKilometers: parseDecimalNumber(form.oneWayKilometers),
    perDiemCents: calculateDomesticPerDiemCents(previewDurationMinutes),
    otherCostsCents: eurosToCents(form.otherCostsEuros),
    employerReimbursedCosts: !form.employerDoesNotReimburseCosts,
    ticketPriceCents: form.transportType === "oeffi-zuschuss" ? eurosToCents(form.ticketPriceEuros) : 0
  };
  const previewTripTaxInput = {
    ...previewTripCosts,
    id: editingId ?? "__preview-trip",
    date: previewDate,
    startTime: previewStartTime || undefined,
    createdAt: editingTrip?.createdAt ?? new Date().toISOString()
  };
  const previewYearBreakdowns = calculatePublicTransportYearBreakdown(
    [...data.trips.filter((trip) => trip.id !== editingId), previewTripTaxInput],
    previewYear,
    publicTransportTaxFreeYearLimitCents
  );
  const previewTaxBreakdown = previewYearBreakdowns.get(previewTripTaxInput.id);
  const previewTravelCostCents = calculateTripTravelCostCents(previewTripCosts);
  const previewPayoutCents = calculatePublicTransportPayoutCents(previewTripCosts);
  const previewTaxPerDiemCents = calculateTaxPerDiemCents(previewDurationMinutes);
  const previewPerDiemDifferentialCents = calculatePerDiemDifferentialCents(previewDurationMinutes, previewTripCosts.perDiemCents, previewTripCosts.employerReimbursedCosts);
  const previewTransportDifferentialCents = previewTaxBreakdown?.transportDifferentialCents ?? calculateTransportDifferentialCents(previewTripCosts);
  const previewOtherCostsDifferentialCents = calculateOtherCostsDifferentialCents(previewTripCosts);
  const previewTaxableTransportSubsidyCents = previewTaxBreakdown?.taxablePublicTransportSubsidyCents ?? calculateTaxablePublicTransportSubsidyCents(previewTripCosts);
  const previewDifferentialCents = calculateTripDifferentialCents({ ...previewTripCosts, durationMinutes: previewDurationMinutes }, previewTransportDifferentialCents);
  const publicTicketAboveSubsidy = previewTripCosts.employerReimbursedCosts
    && form.transportType === "oeffi-zuschuss"
    && calculatePublicTransportTicketRoundTripCents(previewTripCosts) > previewTravelCostCents
    && (previewTaxBreakdown?.publicTransportTaxFreeCents ?? 0) >= previewPayoutCents;
  const mapsUrl = buildGoogleMapsUrl(form.origin, form.destination);
  const openTrips = data.trips.filter((trip) => !trip.done);
  const completedTrips = data.trips.filter((trip) => trip.done);
  const filesByTripId = useMemo(() => {
    const grouped = new Map<string, TripFile[]>();
    data.files.forEach((file) => {
      const tripFiles = grouped.get(file.tripId) ?? [];
      tripFiles.push(file);
      grouped.set(file.tripId, tripFiles);
    });
    return grouped;
  }, [data.files]);
  const currentTripFiles = editingTrip ? filesByTripId.get(editingTrip.id) ?? [] : [];
  const transportOptions = selectableTransportTypes(data.settings?.disabledTransportTypes, [editingTrip?.transportType, form.transportType]);
  const evidenceUploadsEnabled = Boolean(editingTrip && isValidDateKey(form.date));
  const evidenceFilesByZone = useMemo(() => ({
    "google-maps": currentTripFiles.filter((file) => evidenceZoneForFile(file) === "google-maps"),
    "ticket-price": currentTripFiles.filter((file) => evidenceZoneForFile(file) === "ticket-price"),
    other: currentTripFiles.filter((file) => evidenceZoneForFile(file) === "other")
  }), [currentTripFiles]);

  useEffect(() => {
    latestTripDraft.current = { form, editingId };
    saveTripRef.current = data.saveTrip;
    saveDestinationRef.current = data.saveDestination;
    savedDestinationsRef.current = data.savedDestinations;
    municipalitiesRef.current = municipalities;
  }, [form, editingId, data.saveTrip, data.saveDestination, data.savedDestinations, municipalities]);

  useEffect(() => {
    return () => {
      const draft = latestTripDraft.current;
      if (!draft.form.reason.trim()) return;
      if (!isValidDateKey(draft.form.date)) return;
      const startTime = normalizeTimeInput(draft.form.startTime);
      const endTime = normalizeTimeInput(draft.form.endTime);
      const savedStartTime = startTime === null ? undefined : startTime || undefined;
      const savedEndTime = endTime === null ? undefined : endTime || undefined;
      const durationMinutes = savedStartTime && savedEndTime ? calculateTripDurationMinutes(savedStartTime, savedEndTime) : 0;
      const tripCosts = {
        transportType: draft.form.transportType,
        oneWayKilometers: parseDecimalNumber(draft.form.oneWayKilometers),
        perDiemCents: calculateDomesticPerDiemCents(durationMinutes),
        otherCostsCents: eurosToCents(draft.form.otherCostsEuros),
        employerReimbursedCosts: !draft.form.employerDoesNotReimburseCosts,
        ticketPriceCents: draft.form.transportType === "oeffi-zuschuss" ? eurosToCents(draft.form.ticketPriceEuros) : 0
      };
      void saveTripRef.current({
        id: draft.editingId ?? undefined,
        date: draft.form.date,
        startTime: savedStartTime,
        endTime: savedEndTime,
        durationMinutes,
        reason: draft.form.reason.trim(),
        origin: draft.form.origin.trim(),
        destination: draft.form.destination.trim(),
        municipalityCode: draft.form.municipalityCode.trim() || undefined,
        transportType: draft.form.transportType,
        oneWayKilometers: tripCosts.oneWayKilometers,
        perDiemCents: tripCosts.perDiemCents,
        otherCostsCents: tripCosts.otherCostsCents,
        otherCostsDescription: draft.form.otherCostsDescription.trim(),
        employerReimbursedCosts: tripCosts.employerReimbursedCosts,
        ticketPriceCents: tripCosts.ticketPriceCents,
        publicTransportTicketQueryDate: draft.form.transportType === "oeffi-zuschuss" ? draft.form.publicTransportTicketQueryDate || undefined : undefined,
        taxableTransportSubsidyCents: calculateTaxablePublicTransportSubsidyCents(tripCosts),
        transportSubsidyTaxCents: 0,
        note: draft.form.note.trim(),
        done: draft.form.done
      }).then(() => {
        const destinationDraft = automaticDestinationDraft(draft.form.destination, draft.form.reason, draft.form.municipalityCode, savedDestinationsRef.current, municipalitiesRef.current);
        if (destinationDraft) void saveDestinationRef.current(destinationDraft);
      });
    };
  }, []);

  useEffect(() => {
    if (editingTrip) setForm(tripToForm(editingTrip));
  }, [editingTrip]);

  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.BASE_URL}Reflist-2162-Österreichische-Ortschaften.xml`)
      .then((response) => {
        if (!response.ok) throw new Error("Gemeindedatei fehlt");
        return response.text();
      })
      .then((xml) => {
        if (!active) return;
        setMunicipalities(parseMunicipalitiesXml(xml));
        setMunicipalityError(null);
      })
      .catch(() => {
        if (active) setMunicipalityError("Gemeindedatei fehlt");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (municipalities.length === 0 || form.municipalityCode.trim()) return;
    const municipality = findMunicipalityForAddress(form.destination, municipalities);
    if (municipality) setForm((current) => ({ ...current, municipalityCode: municipality.code }));
  }, [form.destination, form.municipalityCode, municipalities]);

  useEffect(() => {
    if (!previewFile) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreviewFile(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewFile]);

  useEffect(() => {
    if (previewFile && !data.files.some((file) => file.id === previewFile.id)) {
      setPreviewFile(null);
    }
  }, [data.files, previewFile]);

  function updateTripField(field: keyof ReturnType<typeof tripToForm>, value: string | boolean) {
    if (field === "date") setTripDateError(undefined);
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (field === "destination" && typeof value === "string") {
        const municipality = findMunicipalityForAddress(value, municipalities);
        if (municipality) next.municipalityCode = municipality.code;
      }
      return next;
    });
  }

  function handleTripTimeBlur(field: "startTime" | "endTime", value: string) {
    const normalized = normalizeTimeInput(value);
    if (normalized === null) {
      setTripTimeErrors((current) => ({ ...current, [field]: "Bitte als HH:MM eingeben, z.B. 07:30." }));
      return;
    }

    setForm((current) => ({ ...current, [field]: normalized }));
    setTripTimeErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function saveTrip(closeAfterSave = false) {
    const startTime = normalizeTimeInput(form.startTime);
    const endTime = normalizeTimeInput(form.endTime);
    const nextErrors: Partial<Record<"startTime" | "endTime", string>> = {};
    if (!isValidDateKey(form.date)) {
      setTripDateError("Bitte ein gültiges Reisedatum eingeben.");
      return;
    }
    if (startTime === null) nextErrors.startTime = "Bitte als HH:MM eingeben, z.B. 07:30.";
    if (endTime === null) nextErrors.endTime = "Bitte als HH:MM eingeben, z.B. 15:30.";
    if (startTime === null || endTime === null) {
      setTripTimeErrors(nextErrors);
      return;
    }
    if (!form.reason.trim()) {
      showToast("Bitte zumindest einen Grund erfassen.");
      return;
    }

    const completeTimes = Boolean(startTime && endTime);
    const durationMinutes = completeTimes ? calculateTripDurationMinutes(startTime, endTime) : 0;
    const perDiemCents = calculateDomesticPerDiemCents(durationMinutes);
    const savedTrip = await data.saveTrip({
      id: editingId ?? undefined,
      date: form.date,
      startTime: startTime || undefined,
      endTime: endTime || undefined,
      durationMinutes,
      reason: form.reason.trim(),
      origin: form.origin.trim(),
      destination: form.destination.trim(),
      municipalityCode: form.municipalityCode.trim() || undefined,
      transportType: form.transportType,
      oneWayKilometers: parseDecimalNumber(form.oneWayKilometers),
      perDiemCents,
      otherCostsCents: eurosToCents(form.otherCostsEuros),
      otherCostsDescription: form.otherCostsDescription.trim(),
      employerReimbursedCosts: !form.employerDoesNotReimburseCosts,
      ticketPriceCents: previewTripCosts.ticketPriceCents,
      publicTransportTicketQueryDate: form.transportType === "oeffi-zuschuss" ? form.publicTransportTicketQueryDate || undefined : undefined,
      taxableTransportSubsidyCents: previewTaxableTransportSubsidyCents,
      transportSubsidyTaxCents: 0,
      note: form.note.trim(),
      done: form.done
    });
    const destinationDraft = automaticDestinationDraft(form.destination, form.reason, form.municipalityCode, data.savedDestinations, municipalities);
    if (destinationDraft) await data.saveDestination(destinationDraft);
    if (closeAfterSave) {
      setEditingId(null);
      setForm(tripToForm());
    } else {
      setEditingId(savedTrip.id);
    }
    setTripTimeErrors({});
    setTripDateError(undefined);
    showToast("Reise gespeichert.");
  }

  async function startNewTrip() {
    if (form.reason.trim()) await saveTrip(true);
    setOriginEditing(false);
    setEditingId(null);
    setForm(tripToForm());
    setTripTimeErrors({});
    setTripDateError(undefined);
  }

  function editTrip(trip: Trip) {
    setOriginEditing(false);
    setEditingId(trip.id);
    setForm(tripToForm(trip));
    setTripTimeErrors({});
    setTripDateError(undefined);
  }

  async function duplicateTrip(trip: Trip) {
    const savedTrip = await data.saveTrip(duplicatedTripDraft(trip));
    setEditingId(savedTrip.id);
    setForm(tripToForm(savedTrip));
    setTripTimeErrors({});
    setTripDateError(undefined);
    showToast("Reise dupliziert.");
  }

  async function removeTrip(id: string) {
    if (!window.confirm("Diese Reise löschen?")) return;
    await data.removeTrip(id);
    if (editingId === id) {
      setEditingId(null);
      setForm(tripToForm());
      setTripDateError(undefined);
    }
    showToast("Reise gelöscht.");
  }

  function openGoogleMaps() {
    if (!mapsUrl) return;
    window.open(mapsUrl, "_blank", "noopener,noreferrer");
  }

  async function saveTripScreenshot(trip: Trip, file: File, zone: TripEvidenceZone) {
    if (!file.type.startsWith("image/")) {
      showToast("Bitte ein Bild als Screenshot einfügen oder auswählen.");
      return;
    }

    const dataUrl = await readFileAsDataUrl(file);
    await data.saveTripFile({
      tripId: trip.id,
      type: evidenceTypeForZone(zone),
      fileName: file.name || `screenshot-${new Date().toISOString().replace(/[:.]/g, "-")}${imageExtension(file.name, file.type)}`,
      mimeType: file.type,
      size: file.size,
      dataUrl,
      description: evidenceDescriptionForZone(zone)
    });
    showToast("Screenshot gespeichert.");
  }

  async function uploadTripScreenshot(trip: Trip | undefined, fileList: FileList | null, zone: TripEvidenceZone) {
    if (!trip) {
      showToast("Reise zuerst speichern, dann Screenshots hinzufügen.");
      return;
    }
    if (!isValidDateKey(form.date)) {
      showToast("Bitte zuerst ein gültiges Reisedatum eingeben und speichern.");
      return;
    }
    const file = fileList?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Bitte ein Bild als Screenshot einfügen oder auswählen.");
      return;
    }

    await saveTripScreenshot(trip, file, zone);
  }

  async function pasteTripScreenshot(event: ClipboardEvent) {
    const zone = hoveredEvidenceZoneRef.current ?? focusedEvidenceZoneRef.current;
    if (!zone) {
      showToast("Zum Einfügen zuerst den gewünschten Screenshot-Bereich fokussieren oder mit der Maus darauf zeigen.");
      return;
    }
    if (!editingTrip) {
      showToast("Reise zuerst speichern, dann Screenshots hinzufügen.");
      return;
    }
    if (!isValidDateKey(form.date)) {
      showToast("Bitte zuerst ein gültiges Reisedatum eingeben und speichern.");
      return;
    }

    const imageItem = event.clipboardData
      ? [...event.clipboardData.items].find((item) => item.type.startsWith("image/"))
      : undefined;
    if (!imageItem) {
      showToast("Bitte ein Bild als Screenshot einfügen oder auswählen.");
      return;
    }

    event.preventDefault();
    const file = imageItem.getAsFile();
    if (!file) {
      showToast("Bitte ein Bild als Screenshot einfügen oder auswählen.");
      return;
    }

    await saveTripScreenshot(editingTrip, file, zone);
  }

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => void pasteTripScreenshot(event);
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  });

  function setEvidenceZoneHovered(zone: TripEvidenceZone | null) {
    hoveredEvidenceZoneRef.current = zone;
    setHoveredEvidenceZone(zone);
  }

  function setEvidenceZoneFocused(zone: TripEvidenceZone | null) {
    focusedEvidenceZoneRef.current = zone;
    setFocusedEvidenceZone(zone);
  }

  function displayedTripFileName(file: TripFile): string {
    const trip = data.trips.find((candidate) => candidate.id === file.tripId);
    const date = editingTrip?.id === file.tripId ? form.date : trip?.date ?? "";
    return tripEvidenceFileName(file, date, filesByTripId.get(file.tripId) ?? []);
  }

  function downloadTripFile(file: TripFile) {
    const anchor = document.createElement("a");
    anchor.href = file.dataUrl;
    anchor.download = displayedTripFileName(file);
    anchor.click();
  }

  async function removeTripFile(file: TripFile) {
    if (!window.confirm(`Screenshot "${displayedTripFileName(file)}" löschen?`)) return;
    await data.removeTripFile(file.id);
    if (previewFile?.id === file.id) setPreviewFile(null);
    showToast("Screenshot gelöscht.");
  }

  const overviewYear = currentYear();
  const overviewYearLimitCents = publicTransportTaxFreeYearLimitForYear(data.settings, overviewYear);
  const yearSummary = summarizeTripsByYear(data.trips, overviewYear, data.tripPayments, overviewYearLimitCents);
  const yearTransportSubsidyRemainingCents = remainingTransportSubsidyYearLimitCents(yearSummary.transportSubsidyCents, overviewYearLimitCents);
  const yearTransportSubsidyLimitCents = Math.max(overviewYearLimitCents ?? 0, 0);
  const openTotals = summarizeTripList(openTrips);
  const originReadOnly = !originEditing && Boolean(form.origin.trim());
  const evidenceDisabledText = !editingTrip
    ? "Reise zuerst speichern, dann Screenshots hinzufügen."
    : "Bitte zuerst ein gültiges Reisedatum eingeben und speichern.";

  return (
    <section className="page-stack dashboard-page trips-page">
      <header className="dashboard-header">
        <div className="trips-title">
          <span className="section-label">Reisekosten</span>
          <h1>{editingId ? "Reise bearbeiten" : "Reise erfassen"}</h1>
          {editingTrip ? <span className="trips-title-detail">{formatDateKey(editingTrip.date)} · {editingTrip.reason || "Ohne Grund"}</span> : null}
        </div>
        <div className="trips-header-actions">
          <Link className="secondary-button" to="/reisekosten/jahr"><CalendarCheck size={17} aria-hidden="true" />Reisen - Jahresübersicht</Link>
          <button className="primary-button" type="button" onClick={() => void startNewTrip()}><Plus size={17} weight="bold" aria-hidden="true" />Neue Reise</button>
        </div>
      </header>
      <section className="dashboard-metrics" aria-label="Kennzahlen">
        <Metric
          title="Offene Reisen"
          value={String(openTrips.length)}
          detail={`${formatEuroCents(openTotals.totalCents)} offen`}
          action={(
            <button className="secondary-button metric-action" type="button" title="Offene Reisen abarbeiten" disabled={openTrips.length === 0} onClick={() => setOpenTripsDialogOpen(true)}>
              <ListChecks size={16} aria-hidden="true" />
              Abarbeiten
            </button>
          )}
        />
        <Metric
          title={`Reisekosten gesamt ${overviewYear}`}
          value={formatEuroCents(yearSummary.totalCents)}
          detail={`${yearSummary.count} ${yearSummary.count === 1 ? "Reise" : "Reisen"} · ${formatKilometers(yearSummary.kilometers)}`}
        />
        <Metric
          title="BEZU Jahresstand"
          value={formatEuroCents(yearSummary.transportSubsidyCents)}
          detail={`BEZU Restgrenze ${formatEuroCents(yearTransportSubsidyRemainingCents)}`}
          tone={yearTransportSubsidyRemainingCents < 0 ? "warning" : "default"}
          progress={{
            value: yearTransportSubsidyLimitCents > 0 ? yearSummary.transportSubsidyCents / yearTransportSubsidyLimitCents : 0,
            tone: yearTransportSubsidyRemainingCents < 0 ? "warning" : "default"
          }}
        />
        <Metric
          title={`Differenz gesamt ${overviewYear}`}
          value={formatEuroCents(yearSummary.differentialCents)}
          detail={`Diäten ${formatEuroCents(yearSummary.perDiemDifferentialCents)} · Werbungskosten ${formatEuroCents(yearSummary.transportDifferentialCents + yearSummary.otherCostsDifferentialCents)}`}
        />
      </section>
      <div className="trips-workspace">
        <div className="trips-main-column">
          <section className="panel trip-entry" aria-label="Reise">
            <section className="trip-entry-block" aria-labelledby="trip-section-dates">
              <h2 id="trip-section-dates" className="trip-entry-heading"><CalendarBlank size={18} weight="duotone" aria-hidden="true" />Reisedaten</h2>
              <div className="trip-entry-grid trip-entry-grid-dates">
                <Field label="Grund"><FitTextArea value={form.reason} baseSize={15} wrapSize={12} onChange={(value) => updateTripField("reason", value)} /></Field>
                <Field label="Datum" error={tripDateError}>
                  <input type="date" value={form.date} aria-invalid={Boolean(tripDateError)} onChange={(event) => updateTripField("date", event.target.value)} />
                </Field>
                <Field label="Zeit von" error={tripTimeErrors.startTime}>
                  <input
                    className="trip-time-input"
                    type="text"
                    inputMode="numeric"
                    placeholder="07:30"
                    value={form.startTime}
                    aria-invalid={Boolean(tripTimeErrors.startTime)}
                    onChange={(event) => updateTripField("startTime", event.target.value)}
                    onBlur={(event) => handleTripTimeBlur("startTime", event.target.value)}
                  />
                </Field>
                <Field label="Zeit bis" error={tripTimeErrors.endTime}>
                  <input
                    className="trip-time-input"
                    type="text"
                    inputMode="numeric"
                    placeholder="15:30"
                    value={form.endTime}
                    aria-invalid={Boolean(tripTimeErrors.endTime)}
                    onChange={(event) => updateTripField("endTime", event.target.value)}
                    onBlur={(event) => handleTripTimeBlur("endTime", event.target.value)}
                  />
                </Field>
              </div>
            </section>
            <section className="trip-entry-block" aria-labelledby="trip-section-route">
              <h2 id="trip-section-route" className="trip-entry-heading"><MapTrifold size={18} weight="duotone" aria-hidden="true" />Route</h2>
              <div className="trip-entry-grid trip-entry-grid-halves">
                <div className="field">
                  <span className="field-label-row">
                    <span id="trip-origin-label">Startort</span>
                    {originReadOnly ? <button className="link-button" type="button" aria-label="Startort ändern" onClick={() => setOriginEditing(true)}>Ändern</button> : null}
                  </span>
                  <FitTextArea
                    value={form.origin}
                    labelledBy="trip-origin-label"
                    readOnly={originReadOnly}
                    autoFocus={originEditing}
                    tall
                    onChange={(value) => updateTripField("origin", value)}
                    onBlur={() => setOriginEditing(false)}
                  />
                </div>
                <Field label="Zieladresse">
                  <div className="input-with-button">
                    <FitTextArea value={form.destination} tall onChange={(value) => updateTripField("destination", value)} />
                    <button className="icon-button" type="button" title="Zieladressen öffnen" aria-label="Zieladressen öffnen" onClick={() => setDestinationPickerOpen(true)}>
                      <MapPin size={18} />
                    </button>
                  </div>
                </Field>
                <Field label="Gemeindekennzahl">
                  <div className="input-with-button">
                    <input value={form.municipalityCode} onChange={(event) => updateTripField("municipalityCode", event.target.value)} />
                    <button className="icon-button" type="button" title="Ortschaft suchen" aria-label="Ortschaft suchen" onClick={() => setMunicipalityPickerOpen(true)}>
                      <MagnifyingGlass size={18} />
                    </button>
                  </div>
                </Field>
                <Field label="Einfache Strecke (km)">
                  <div className="input-with-button">
                    <input inputMode="decimal" placeholder="0" value={form.oneWayKilometers} onChange={(event) => updateTripField("oneWayKilometers", event.target.value)} />
                    <button className="icon-button" type="button" title="Google Maps öffnen" aria-label="Google Maps öffnen" disabled={!mapsUrl} onClick={openGoogleMaps}>
                      <MapTrifold size={18} />
                    </button>
                  </div>
                </Field>
              </div>
            </section>
            <section className="trip-entry-block" aria-labelledby="trip-section-costs">
              <h2 id="trip-section-costs" className="trip-entry-heading"><Car size={18} weight="duotone" aria-hidden="true" />Fahrtkosten</h2>
              <fieldset className="choice-group">
                <legend>Fahrtkostenart</legend>
                <div className="choice-pills">
                  {transportOptions.map((option) => (
                    <label key={option} className={`choice-pill${form.transportType === option ? " is-selected" : ""}`}>
                      <input type="radio" name="trip-transport-type" value={option} checked={form.transportType === option} onChange={() => updateTripField("transportType", option)} />
                      {TRANSPORT_LABELS[option]}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.transportType === "oeffi-zuschuss" ? (
                <div className="trip-entry-grid trip-entry-grid-halves">
                  <div className="field-stack">
                    <Field label="Ticketpreis je Richtung (EUR)">
                      <input inputMode="decimal" value={form.ticketPriceEuros} onChange={(event) => updateTripField("ticketPriceEuros", event.target.value)} />
                    </Field>
                    <span className="field-help">Einzelpreis erfassen; Hin- und Rückreise gelten jeweils mit diesem Preis.</span>
                  </div>
                  <Field label="ÖBB-Abfrage am">
                    <input type="date" value={form.publicTransportTicketQueryDate} onChange={(event) => updateTripField("publicTransportTicketQueryDate", event.target.value)} />
                  </Field>
                </div>
              ) : null}
            </section>
            <section className="trip-entry-block" aria-labelledby="trip-section-other">
              <h2 id="trip-section-other" className="trip-entry-heading"><Receipt size={18} weight="duotone" aria-hidden="true" />Sonstiges</h2>
              <div className="trip-entry-grid trip-entry-grid-other">
                <Field label="Sonstige Kosten (EUR)"><input inputMode="decimal" value={form.otherCostsEuros} onChange={(event) => updateTripField("otherCostsEuros", event.target.value)} /></Field>
                <Field label="Beschreibung sonstige Kosten"><input value={form.otherCostsDescription} onChange={(event) => updateTripField("otherCostsDescription", event.target.value)} /></Field>
              </div>
              <label className="check-row"><input type="checkbox" checked={form.employerDoesNotReimburseCosts} onChange={(event) => updateTripField("employerDoesNotReimburseCosts", event.target.checked)} /> Arbeitgeber ersetzt keine Kosten</label>
            </section>
            <section className="trip-entry-block" aria-labelledby="trip-section-notes">
              <h2 id="trip-section-notes" className="trip-entry-heading"><NotePencil size={18} weight="duotone" aria-hidden="true" />Zusätzliche Notizen</h2>
              <Field label="Notiz"><textarea value={form.note} rows={2} onChange={(event) => updateTripField("note", event.target.value)} /></Field>
            </section>
          </section>
          {publicTicketAboveSubsidy ? <Notice tone="warning" title="Ticketpreise liegen über dem Öffi-BEZU" text="Es wird der Ticketpreis für Hin- und Rückreise ersetzt; dadurch entsteht kein steuerpflichtiger Öffi-BEZU." /> : null}
          <section className="panel trip-evidence-card" aria-label="Screenshots und Nachweise">
            <div className="trip-evidence-card-heading">
              <h2 className="trip-entry-heading">Screenshots und Nachweise</h2>
              <p className="muted">{evidenceUploadsEnabled ? "Mit Strg+V oder Cmd+V hier einfügen." : evidenceDisabledText}</p>
            </div>
            <div className="trip-evidence-zones">
              {TRIP_EVIDENCE_ZONES.map((zone) => {
                const ZoneIcon = zone.icon;
                const zoneFiles = evidenceFilesByZone[zone.key];
                const isActive = hoveredEvidenceZone === zone.key || (!hoveredEvidenceZone && focusedEvidenceZone === zone.key);
                return (
                  <section
                    key={zone.key}
                    className={`trip-form-evidence trip-form-evidence-${zone.key} ${evidenceUploadsEnabled ? "" : "trip-form-evidence-disabled"} ${isActive ? "trip-form-evidence-active" : ""}`.trim()}
                    aria-labelledby={`trip-form-evidence-${zone.key}-title`}
                    tabIndex={evidenceUploadsEnabled ? 0 : -1}
                    onMouseEnter={() => setEvidenceZoneHovered(zone.key)}
                    onMouseLeave={() => setEvidenceZoneHovered(null)}
                    onFocus={() => setEvidenceZoneFocused(zone.key)}
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget)) setEvidenceZoneFocused(null);
                    }}
                  >
                    <div className="trip-evidence-heading">
                      <span id={`trip-form-evidence-${zone.key}-title`} className="trip-evidence-title">
                        <ZoneIcon size={17} weight="duotone" aria-hidden="true" />
                        {zone.title}
                      </span>
                      <label
                        className={`icon-button trip-evidence-icon-button file-upload-button ${evidenceUploadsEnabled ? "" : "file-upload-button-disabled"}`.trim()}
                        title={`${zone.title}: Datei auswählen`}
                      >
                        <UploadSimple size={16} aria-hidden="true" />
                        <input
                          type="file"
                          accept="image/*"
                          disabled={!evidenceUploadsEnabled}
                          aria-label={`${zone.title}: Datei auswählen`}
                          onChange={(event) => {
                            void uploadTripScreenshot(editingTrip, event.target.files, zone.key);
                            event.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                    {zoneFiles.length === 0 ? <span className="muted trip-evidence-empty">{zone.emptyText}</span> : null}
                    {zoneFiles.map((file) => (
                      <div key={file.id} className="trip-evidence-item">
                        <button className="trip-evidence-preview-button" type="button" onClick={() => setPreviewFile(file)}>
                          <img src={file.dataUrl} alt="" />
                          <span>
                            <strong>{displayedTripFileName(file)}</strong>
                            <small>{tripFileTypeLabel(file.type)} · {formatFileSize(file.size)}</small>
                          </span>
                        </button>
                        <div className="trip-evidence-actions">
                          <button className="icon-button trip-evidence-icon-button" type="button" title="Herunterladen" aria-label="Herunterladen" onClick={() => downloadTripFile(file)}>
                            <DownloadSimple size={16} aria-hidden="true" />
                          </button>
                          <button className="icon-button trip-evidence-icon-button danger-icon-button" type="button" title="Löschen" aria-label="Löschen" onClick={() => void removeTripFile(file)}>
                            <Trash size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          </section>
          <div className="panel trip-save-bar">
            <label className="check-row"><input type="checkbox" checked={form.done} onChange={(event) => updateTripField("done", event.target.checked)} /> Erledigt</label>
            <div className="trip-save-actions">
              <button className="secondary-button" type="button" onClick={() => void saveTrip(true)}>Speichern und Schließen</button>
              <button className="primary-button" type="button" onClick={() => void saveTrip(false)}>{editingId ? "Änderungen speichern" : "Reise speichern"}</button>
            </div>
          </div>
        </div>
        <TripCostPanel
          durationMinutes={previewDurationMinutes}
          kilometers={previewTripCosts.oneWayKilometers * 2}
          totalCents={calculateTripTotalCents(previewTripCosts)}
          travelCostCents={previewPayoutCents}
          perDiemCents={previewTripCosts.perDiemCents}
          otherCostsCents={previewTripCosts.otherCostsCents}
          taxPerDiemCents={previewTaxPerDiemCents}
          taxableTransportSubsidyCents={previewTaxableTransportSubsidyCents}
          perDiemDifferentialCents={previewPerDiemDifferentialCents}
          transportDifferentialCents={previewTransportDifferentialCents}
          otherCostsDifferentialCents={previewOtherCostsDifferentialCents}
          differentialCents={previewDifferentialCents}
        />
      </div>
      <TripTablePanel
        openTrips={openTrips}
        completedTrips={completedTrips}
        tab={tripListTab}
        selectedId={editingId}
        onTabChange={setTripListTab}
        onWorklist={() => setOpenTripsDialogOpen(true)}
        onEdit={editTrip}
        onDuplicate={duplicateTrip}
        onDelete={(trip) => removeTrip(trip.id)}
      />
      {openTripsDialogOpen ? (
        <OpenTripsDialog
          trips={openTrips}
          filesByTripId={filesByTripId}
          municipalities={municipalities}
          showToast={showToast}
          onPreviewFile={setPreviewFile}
          onDownloadFile={downloadTripFile}
          onClose={() => setOpenTripsDialogOpen(false)}
          onDone={(trip) => data.saveTrip({ ...stripTripMeta(trip), id: trip.id, done: true })}
        />
      ) : null}
      {previewFile ? (
        <ModalOverlay labelledBy="trip-file-preview-title" onClose={() => setPreviewFile(null)}>
          <div className="trip-file-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="panel-heading">
              <div>
                <span id="trip-file-preview-title" className="section-label">Screenshot-Vorschau</span>
                <strong>{displayedTripFileName(previewFile)}</strong>
              </div>
              <button className="icon-button" type="button" title="Vorschau schließen" aria-label="Vorschau schließen" onClick={() => setPreviewFile(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="trip-file-preview-frame">
              <img src={previewFile.dataUrl} alt={displayedTripFileName(previewFile)} />
            </div>
            <div className="trip-file-preview-meta">
              <span>{tripFileTypeLabel(previewFile.type)}</span>
              <span>{formatFileSize(previewFile.size)}</span>
            </div>
            <div className="trip-evidence-actions">
              <button className="secondary-button" type="button" onClick={() => downloadTripFile(previewFile)}>
                <DownloadSimple size={17} />
                Herunterladen
              </button>
              <button className="danger-button" type="button" onClick={() => void removeTripFile(previewFile)}>Löschen</button>
            </div>
          </div>
        </ModalOverlay>
      ) : null}
      {destinationPickerOpen ? (
        <DestinationPicker
          destinations={data.savedDestinations}
          municipalities={municipalities}
          municipalityError={municipalityError}
          currentDestination={form.destination}
          currentMunicipalityCode={form.municipalityCode}
          onSave={(destination) => data.saveDestination(destination)}
          onDelete={(id) => data.removeDestination(id)}
          onPick={(destination) => {
            setForm((current) => ({ ...current, destination: destination.address, municipalityCode: destination.municipalityCode ?? "" }));
            setDestinationPickerOpen(false);
          }}
          onClose={() => setDestinationPickerOpen(false)}
        />
      ) : null}
      {municipalityPickerOpen ? (
        <MunicipalityPicker
          municipalities={municipalities}
          municipalityError={municipalityError}
          initialQuery={municipalityQueryFromAddress(form.destination)}
          onPick={(municipality) => {
            setForm((current) => ({ ...current, municipalityCode: municipality.code }));
            setMunicipalityPickerOpen(false);
          }}
          onClose={() => setMunicipalityPickerOpen(false)}
        />
      ) : null}
    </section>
  );
}

type TripTableActions = {
  onEdit: (trip: Trip) => void;
  onDuplicate: (trip: Trip) => void | Promise<void>;
  onDelete: (trip: Trip) => void | Promise<void>;
};

function TripTablePanel({
  openTrips,
  completedTrips,
  tab,
  selectedId,
  onTabChange,
  onWorklist,
  onEdit,
  onDuplicate,
  onDelete
}: {
  openTrips: Trip[];
  completedTrips: Trip[];
  tab: "open" | "done";
  selectedId: string | null;
  onTabChange: (tab: "open" | "done") => void;
  onWorklist: () => void;
} & TripTableActions) {
  const openTotals = summarizeTripList(openTrips);
  const completedGroups = groupTripsByMonth(completedTrips);
  const actions = { onEdit, onDuplicate, onDelete };

  return (
    <section className="panel trip-table-panel" aria-label="Reisen">
      <div className="trip-table-toolbar">
        <div className="trip-tabs" role="tablist" aria-label="Reisen">
          <button type="button" role="tab" id="trip-tab-open" aria-selected={tab === "open"} aria-controls="trip-tabpanel" onClick={() => onTabChange("open")}>
            Offene Reisen <span className="trip-tab-count">{openTrips.length}</span>
          </button>
          <button type="button" role="tab" id="trip-tab-done" aria-selected={tab === "done"} aria-controls="trip-tabpanel" onClick={() => onTabChange("done")}>
            Erledigte Reisen <span className="trip-tab-count">{completedTrips.length}</span>
          </button>
        </div>
        <button className="secondary-button" type="button" disabled={openTrips.length === 0} onClick={onWorklist}>
          <ListChecks size={17} aria-hidden="true" />
          Offene Reisen abarbeiten
        </button>
      </div>
      <div id="trip-tabpanel" role="tabpanel" aria-labelledby={tab === "open" ? "trip-tab-open" : "trip-tab-done"}>
        {tab === "open" ? (
          openTrips.length === 0 ? <p className="muted trip-table-empty">Keine offenen Reisen.</p> : (
            <div className="trip-table" role="table" aria-label="Offene Reisen">
              <TripTableHeader />
              {openTrips.map((trip) => <TripTableRow key={trip.id} trip={trip} selected={trip.id === selectedId} {...actions} />)}
              <div className="trip-table-row trip-table-total" role="row">
                <span className="trip-table-date" role="cell">Summe</span>
                <span className="trip-table-journey muted" role="cell">{openTotals.count} {openTotals.count === 1 ? "Reise" : "Reisen"}</span>
                <span className="trip-table-value trip-table-duration" role="cell">{formatMinutes(openTotals.durationMinutes)}</span>
                <span className="trip-table-value trip-table-distance" role="cell">{formatKilometers(openTotals.kilometers)}</span>
                <span className="trip-table-value" role="cell">{formatEuroCents(openTotals.totalCents)}</span>
                <span className="trip-table-value trip-table-differential" role="cell">{formatEuroCents(openTotals.differentialCents)}</span>
                <span role="cell" />
              </div>
            </div>
          )
        ) : (
          completedTrips.length === 0 ? <p className="muted trip-table-empty">Keine erledigten Reisen.</p> : (
            <div className="trip-table" role="table" aria-label="Erledigte Reisen">
              <TripTableHeader />
              {completedGroups.map((group) => (
                <div key={group.monthKey} className="trip-table-group" role="rowgroup" aria-label={group.label}>
                  <div className="trip-table-month" role="row">
                    <span role="cell">{group.label}</span>
                    <span role="cell">{formatEuroCents(group.totalCents)}</span>
                  </div>
                  {group.trips.map((trip) => <TripTableRow key={trip.id} trip={trip} selected={trip.id === selectedId} {...actions} />)}
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </section>
  );
}

function TripTableHeader() {
  return (
    <div className="trip-table-row trip-table-head" role="row">
      <span className="trip-table-date" role="columnheader">Datum</span>
      <span className="trip-table-journey" role="columnheader">Reise</span>
      <span className="trip-table-value trip-table-duration" role="columnheader">Dauer</span>
      <span className="trip-table-value trip-table-distance" role="columnheader">Strecke</span>
      <span className="trip-table-value" role="columnheader">Betrag</span>
      <span className="trip-table-value trip-table-differential" role="columnheader">Differenz</span>
      <span role="columnheader"><span className="sr-only">Aktionen</span></span>
    </div>
  );
}

function TripTableRow({ trip, selected, onEdit, onDuplicate, onDelete }: { trip: Trip; selected: boolean } & TripTableActions) {
  const [menuOpen, setMenuOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tripName = `${formatDateKey(trip.date)} · ${trip.reason || "Ohne Grund"}`;
  const origin = formatTripOrigin(trip.origin);
  const dateLabel = splitTripDateLabel(trip.date);
  const incomplete = isTripIncomplete(trip);

  useEffect(() => {
    if (!menuOpen) return;
    actionsRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();

    const closeOnPointerDown = (event: globalThis.PointerEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setMenuOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);

  const runMenuAction = (action: () => void | Promise<void>) => {
    setMenuOpen(false);
    void action();
  };

  return (
    <article
      className={`trip-table-row trip-table-trip${trip.done ? " trip-row-done" : ""}${incomplete ? " trip-row-incomplete" : ""}${selected ? " is-selected" : ""}`}
      role="row"
      aria-current={selected ? "true" : undefined}
    >
      <span className="trip-table-date" role="cell" data-label="Datum">
        <span>{dateLabel.date}</span>
        <small>{dateLabel.weekday}</small>
      </span>
      <div className="trip-table-journey" role="cell">
        <div className="trip-table-title">
          <strong>{trip.reason || "Ohne Grund"}</strong>
          {incomplete ? <span className="trip-incomplete-badge">Unvollständig</span> : null}
        </div>
        <span className="trip-table-meta" title={trip.note || undefined}>
          <span className="trip-table-inline-date">{dateLabel.date} · </span>
          {origin}{origin ? " → " : ""}{trip.destination || "-"} · {TRANSPORT_LABELS[trip.transportType]}
          {trip.note ? ` · ${trip.note}` : ""}
        </span>
      </div>
      <span className="trip-table-value trip-table-duration" data-label="Dauer" role="cell">{formatMinutes(trip.durationMinutes)}</span>
      <span className="trip-table-value trip-table-distance" data-label="Strecke" role="cell">{formatKilometers(trip.oneWayKilometers * 2)}</span>
      <strong className="trip-table-value" data-label="Betrag" role="cell">{formatEuroCents(calculateTripTotalCents(trip))}</strong>
      <span className="trip-table-value trip-table-differential" data-label="Differenz" role="cell">{formatEuroCents(calculateTripDifferentialCents(trip))}</span>
      <div className="trip-actions" role="cell" ref={actionsRef}>
        <button className={`icon-button trip-action-button${selected ? " is-active" : ""}`} type="button" title="Bearbeiten" aria-label="Bearbeiten" onClick={() => onEdit(trip)}>
          <PencilSimple size={17} aria-hidden="true" />
        </button>
        <button
          ref={triggerRef}
          className="icon-button trip-action-button"
          type="button"
          title="Weitere Aktionen"
          aria-label={`Weitere Aktionen für ${tripName}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <DotsThreeVertical size={19} weight="bold" aria-hidden="true" />
        </button>
        {menuOpen ? (
          <div className="trip-action-menu" role="menu" aria-label={`Aktionen für ${tripName}`}>
            <button type="button" role="menuitem" onClick={() => runMenuAction(() => onDuplicate(trip))}>
              <Copy size={17} aria-hidden="true" />
              Duplizieren
            </button>
            <button className="trip-action-menu-danger" type="button" role="menuitem" onClick={() => runMenuAction(() => onDelete(trip))}>
              <Trash size={17} aria-hidden="true" />
              Löschen
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}

function TripCostPanel({
  durationMinutes,
  kilometers,
  totalCents,
  travelCostCents,
  perDiemCents,
  otherCostsCents,
  taxPerDiemCents,
  taxableTransportSubsidyCents,
  perDiemDifferentialCents,
  transportDifferentialCents,
  otherCostsDifferentialCents,
  differentialCents
}: {
  durationMinutes: number;
  kilometers: number;
  totalCents: number;
  travelCostCents: number;
  perDiemCents: number;
  otherCostsCents: number;
  taxPerDiemCents: number;
  taxableTransportSubsidyCents: number;
  perDiemDifferentialCents: number;
  transportDifferentialCents: number;
  otherCostsDifferentialCents: number;
  differentialCents: number;
}) {
  const shares = tripCostShares(perDiemCents, travelCostCents, otherCostsCents);
  const costRow = (label: string, cents: number, swatch?: string) => (
    <div className={cents === 0 ? "is-zero" : undefined}>
      <dt>{swatch ? <i className={`trip-cost-swatch trip-cost-swatch-${swatch}`} aria-hidden="true" /> : null}{label}</dt>
      <dd>{formatEuroCents(cents)}</dd>
    </div>
  );

  return (
    <aside className="panel trip-cost-panel" aria-label="Aktuelle Kostenauswertung">
      <span className="section-label">Aktuelle Kostenauswertung</span>
      <div className="trip-cost-hero">
        <div className={totalCents === 0 ? "is-zero" : undefined}>
          <span>Gesamt</span>
          <strong>{formatEuroAmount(totalCents)}</strong>
          <small>EUR</small>
        </div>
        <div className={`trip-cost-hero-accent${differentialCents === 0 ? " is-zero" : ""}`}>
          <span>Differenz gesamt</span>
          <strong>{formatEuroAmount(differentialCents)}</strong>
          <small>EUR</small>
        </div>
      </div>
      <div className="trip-cost-facts">
        <span>Dauer <b>{formatMinutes(durationMinutes)}</b></span>
        <span>Kilometer gesamt <b>{formatKilometers(kilometers)}</b></span>
      </div>
      <div className="trip-cost-group">
        <span className="trip-cost-group-title">Kosten</span>
        <div
          className="trip-cost-bar"
          role="img"
          aria-label={`Diäten Arbeitgeber ${formatEuroCents(perDiemCents)}, Fahrtkosten ${formatEuroCents(travelCostCents)}, Sonstige Kosten ${formatEuroCents(otherCostsCents)}`}
        >
          <span className="trip-cost-swatch-per-diem" style={{ width: `${shares.perDiem}%` }} />
          <span className="trip-cost-swatch-travel" style={{ width: `${shares.travel}%` }} />
          <span className="trip-cost-swatch-other" style={{ width: `${shares.other}%` }} />
        </div>
        <dl className="trip-cost-list">
          {costRow("Diäten Arbeitgeber", perDiemCents, "per-diem")}
          {costRow("Fahrtkosten", travelCostCents, "travel")}
          {costRow("Sonstige Kosten", otherCostsCents, "other")}
        </dl>
      </div>
      <details className="trip-cost-details" open>
        <summary>Steuer &amp; Differenz</summary>
        <dl className="trip-cost-list">
          {costRow("Diäten steuerlich", taxPerDiemCents)}
          {costRow("Steuerpfl. Öffi-BEZU", taxableTransportSubsidyCents)}
          <div className="trip-cost-separator" aria-hidden="true" />
          {costRow("Differenz Diäten", perDiemDifferentialCents)}
          {costRow("Werbungskosten Fahrtkosten", transportDifferentialCents)}
          {costRow("Werbungskosten Sonstiges", otherCostsDifferentialCents)}
          <div className="trip-cost-grand-total"><dt>Differenz gesamt</dt><dd>{formatEuroCents(differentialCents)}</dd></div>
        </dl>
      </details>
    </aside>
  );
}

function TripsYearView({ data, showToast }: { data: WorkData; showToast: ShowToast }) {
  const navigate = useNavigate();
  const params = useParams();
  const year = yearFromUrlParam(params.year);
  const today = todayKey(data.clock);
  const yearOptions = tripYearOptions(data.trips, currentYear(), year);
  const publicTransportTaxFreeYearLimitCents = publicTransportTaxFreeYearLimitForYear(data.settings, year);
  const summary = summarizeTripsByYear(data.trips, year, data.tripPayments, publicTransportTaxFreeYearLimitCents);
  const months = summarizeTripsByYearMonth(data.trips, year, today, publicTransportTaxFreeYearLimitCents);
  const transportSubsidyRemainingCents = remainingTransportSubsidyYearLimitCents(summary.transportSubsidyCents, publicTransportTaxFreeYearLimitCents);
  const transportSubsidyYearLimitCents = Math.max(publicTransportTaxFreeYearLimitCents ?? 0, 0);
  const [paymentForm, setPaymentForm] = useState(() => tripPaymentToForm());
  const [paymentAmountError, setPaymentAmountError] = useState<string | undefined>();
  const [yearLimitEuros, setYearLimitEuros] = useState(() => publicTransportYearLimitToForm(data.settings, year));
  const [yearLimitError, setYearLimitError] = useState<string | undefined>();
  const [yearLimitEditing, setYearLimitEditing] = useState(false);
  const yearPayments = data.tripPayments.filter((payment) => payment.year === year).sort((left, right) => right.date.localeCompare(left.date));
  const yearIndex = yearOptions.indexOf(year);
  const previousYear = yearIndex >= 0 ? yearOptions[yearIndex + 1] : undefined;
  const nextYear = yearIndex > 0 ? yearOptions[yearIndex - 1] : undefined;
  const oldestOpenStatus = summary.oldestOpenTrip ? tripSubmissionStatus(summary.oldestOpenTrip.date, today) : null;
  const oldestOpenLate = Boolean(oldestOpenStatus && oldestOpenStatus.level !== "ok");
  const paidShare = summary.totalCents > 0 ? Math.min(Math.max(summary.paidCents / summary.totalCents, 0), 1) * 100 : 0;
  const differentialShares = tripCostShares(summary.perDiemDifferentialCents, summary.transportDifferentialCents, summary.otherCostsDifferentialCents);
  const maxMonthCents = Math.max(0, ...months.map((month) => month.totalCents));

  useEffect(() => {
    setYearLimitEuros(publicTransportYearLimitToForm(data.settings, year));
    setYearLimitError(undefined);
  }, [data.settings, year]);

  useEffect(() => {
    setYearLimitEditing(false);
  }, [year]);

  function printAdvertisingCostsExport() {
    const rows = buildTripAdvertisingCostsExportRows(data.trips, year, publicTransportTaxFreeYearLimitCents);
    if (rows.length === 0) {
      showToast("Keine Reisen für dieses Jahr vorhanden.");
      return;
    }

    const exportSummary = summarizeTripAdvertisingCostsExport(rows, data.tripPayments, year);
    const html = buildTripAdvertisingCostsPrintHtml({ year, rows, summary: exportSummary, payments: data.tripPayments });
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      showToast("Druckansicht konnte nicht geöffnet werden.");
      return;
    }

    printWindow.opener = null;
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    window.setTimeout(() => printWindow.print(), 100);
  }

  async function savePayment() {
    const amountCents = parseEuroCentsInput(paymentForm.amountEuros);
    if (amountCents === null || amountCents <= 0) {
      setPaymentAmountError("Bitte einen Betrag größer 0 eingeben.");
      return;
    }

    setPaymentAmountError(undefined);
    await data.saveTripPayment({
      year,
      date: paymentForm.date || todayKey(),
      amountCents,
      note: paymentForm.note.trim()
    });
    setPaymentForm(tripPaymentToForm());
    showToast("Überweisung gespeichert.");
  }

  async function saveYearLimit() {
    const nextError = validateEuroField(yearLimitEuros, true);
    if (nextError) {
      setYearLimitError(nextError);
      return;
    }

    const amountCents = yearLimitEuros.trim() === "" ? null : parseEuroCentsInput(yearLimitEuros);
    setYearLimitError(undefined);
    await data.saveSettings({
      publicTransportTaxFreeYearLimitsCents: {
        ...(data.settings?.publicTransportTaxFreeYearLimitsCents ?? {}),
        [String(year)]: amountCents
      }
    });
    setYearLimitEditing(false);
    showToast(`Öffi-BEZU-Jahresdeckel ${year} gespeichert.`);
  }

  function cancelYearLimitEdit() {
    setYearLimitEuros(publicTransportYearLimitToForm(data.settings, year));
    setYearLimitError(undefined);
    setYearLimitEditing(false);
  }

  async function removePayment(payment: TravelExpensePayment) {
    if (!window.confirm(`Überweisung ${formatEuroCents(payment.amountCents)} löschen?`)) return;
    await data.removeTripPayment(payment.id);
    showToast("Überweisung gelöscht.");
  }

  function differentialRow(label: string, totalCents: number, openCents: number, className?: string) {
    return (
      <tr className={className}>
        <th scope="row">{label}</th>
        <td className={totalCents === 0 ? "is-zero" : undefined}>{formatEuroAmount(totalCents)}</td>
        <td className={openCents === 0 ? "is-zero" : "year-differential-open"}>{formatEuroAmount(openCents)}</td>
      </tr>
    );
  }

  return (
    <section className="page-stack dashboard-page trips-year-page">
      <header className="dashboard-header">
        <div className="trips-title">
          <span className="section-label">Reisekosten</span>
          <h1>Jahresübersicht</h1>
        </div>
        <div className="trips-header-actions">
          <button className="secondary-button" type="button" onClick={printAdvertisingCostsExport}>
            <Printer size={17} aria-hidden="true" /> Werbungskosten-PDF
          </button>
          <div className="year-stepper" role="group" aria-label="Jahr wählen">
            <button className="icon-button" type="button" title="Vorjahr" aria-label="Vorjahr" disabled={previousYear === undefined} onClick={() => { if (previousYear !== undefined) navigate(`/reisekosten/jahr/${previousYear}`); }}>
              <CaretLeft size={17} aria-hidden="true" />
            </button>
            <label className="year-stepper-select">
              <span>Jahr</span>
              <select value={year} onChange={(event) => navigate(`/reisekosten/jahr/${event.target.value}`)}>
                {yearOptions.map((optionYear) => (
                  <option key={optionYear} value={optionYear}>{optionYear}</option>
                ))}
              </select>
            </label>
            <button className="icon-button" type="button" title="Folgejahr" aria-label="Folgejahr" disabled={nextYear === undefined} onClick={() => { if (nextYear !== undefined) navigate(`/reisekosten/jahr/${nextYear}`); }}>
              <CaretRight size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <section className="dashboard-metrics" aria-label="Kennzahlen">
        <Metric
          title={`Reisekosten gesamt ${year}`}
          value={formatEuroCents(summary.totalCents)}
          detail={`${summary.count} ${summary.count === 1 ? "Reise" : "Reisen"} · ${summary.doneCount} erledigt`}
        >
          <p className="metric-subdetail">{formatKilometers(summary.kilometers)} · {formatMinutes(summary.durationMinutes)}</p>
        </Metric>
        <Metric
          title="Offen nach Überweisung"
          value={formatEuroCents(summary.remainingPayoutCents)}
          detail={`Überwiesen ${formatEuroCents(summary.paidCents)}`}
        />
        <Metric
          title="BEZU Jahresstand"
          value={formatEuroCents(summary.transportSubsidyCents)}
          detail={`BEZU Restgrenze ${formatEuroCents(transportSubsidyRemainingCents)}`}
          tone={transportSubsidyRemainingCents < 0 ? "warning" : "default"}
          progress={{
            value: transportSubsidyYearLimitCents > 0 ? summary.transportSubsidyCents / transportSubsidyYearLimitCents : 0,
            tone: transportSubsidyRemainingCents < 0 ? "warning" : "default"
          }}
        >
          {yearLimitEditing ? (
            <form className="year-limit-inline" onSubmit={(event) => { event.preventDefault(); void saveYearLimit(); }}>
              <label htmlFor="year-limit-input">Jahresdeckel {year}</label>
              <div className="year-limit-inline-row">
                <span className="amount-input-wrap">
                  <input
                    id="year-limit-input"
                    inputMode="decimal"
                    value={yearLimitEuros}
                    aria-invalid={Boolean(yearLimitError)}
                    placeholder="leer"
                    autoFocus
                    onKeyDown={(event) => { if (event.key === "Escape") cancelYearLimitEdit(); }}
                    onChange={(event) => { setYearLimitEuros(event.target.value); setYearLimitError(undefined); }}
                  />
                  <span>EUR</span>
                </span>
                <button className="primary-button" type="submit">Speichern</button>
              </div>
              {yearLimitError ? <small className="field-error">{yearLimitError}</small> : null}
              <button className="link-button year-limit-cancel" type="button" onClick={cancelYearLimitEdit}>Abbrechen</button>
            </form>
          ) : (
            <div className="year-limit-summary">
              <span>Jahresdeckel {year}: {publicTransportTaxFreeYearLimitCents === null ? "leer" : formatEuroCents(publicTransportTaxFreeYearLimitCents)}</span>
              <button className="link-button" type="button" aria-label={`Jahresdeckel ${year} ändern`} onClick={() => setYearLimitEditing(true)}>Ändern</button>
            </div>
          )}
        </Metric>
        <Metric
          title={`Differenz gesamt ${year}`}
          value={formatEuroCents(summary.differentialCents)}
          detail={`Diäten ${formatEuroCents(summary.perDiemDifferentialCents)} · Werbungskosten ${formatEuroCents(summary.transportDifferentialCents + summary.otherCostsDifferentialCents)}`}
        />
      </section>

      {transportSubsidyRemainingCents < 0 ? <Notice tone="warning" title="BEZU-Grenze überschritten" text={`Die Jahresgrenze ist um ${formatEuroCents(Math.abs(transportSubsidyRemainingCents))} überschritten.`} /> : null}

      <div className="year-overview-workspace">
        <section className="panel year-payout" aria-labelledby="year-payout-heading">
          <h2 id="year-payout-heading" className="trip-entry-heading"><Money size={18} weight="duotone" aria-hidden="true" />Auszahlung</h2>
          <div className="year-payout-grid">
            <div className="year-payout-calc">
              <dl className="year-payout-equation">
                <div><dt>Reisekosten gesamt</dt><dd>{formatEuroCents(summary.totalCents)}</dd></div>
                <div><dt><span aria-hidden="true">−</span>Überwiesen</dt><dd>{formatEuroCents(summary.paidCents)}</dd></div>
                <div className="year-payout-result"><dt><span aria-hidden="true">=</span>Offen nach Überweisung</dt><dd>{formatEuroCents(summary.remainingPayoutCents)}</dd></div>
              </dl>
              <div className="year-share-bar" role="img" aria-label={`Überwiesen ${formatEuroCents(summary.paidCents)} von ${formatEuroCents(summary.totalCents)}`}>
                <span className="is-done" style={{ width: `${paidShare}%` }} />
                <span className="is-open" style={{ width: `${summary.totalCents > 0 ? 100 - paidShare : 0}%` }} />
              </div>
            </div>
            <div className="year-open-trips">
              <h3>Offene Reiserechnungen</h3>
              <dl className="detail-list">
                <div><dt>Offene Anzahl</dt><dd>{summary.openCount}</dd></div>
                <div><dt>Offener Gesamtbetrag</dt><dd>{formatEuroCents(summary.openTotalCents)}</dd></div>
                <div className={oldestOpenLate ? "year-oldest-late" : undefined}>
                  <dt>Älteste offene Reise</dt>
                  <dd>
                    {summary.oldestOpenTrip ? (
                      <>
                        <span className="year-oldest-date">{oldestOpenLate ? <span className="deadline-mark" aria-hidden="true">!</span> : null}{formatDateKey(summary.oldestOpenTrip.date)}</span>
                        {oldestOpenLate && oldestOpenStatus ? <small>{oldestOpenStatus.level === "overdue" ? "Frist abgelaufen am" : "Frist bis"} {splitTripDateLabel(oldestOpenStatus.deadline).date}</small> : null}
                      </>
                    ) : "-"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="year-payments">
            <h3>Überweisungen</h3>
            <div className="year-payment-form">
              <Field label="Datum">
                <input type="date" value={paymentForm.date} onChange={(event) => setPaymentForm((current) => ({ ...current, date: event.target.value }))} />
              </Field>
              <Field label="Betrag (EUR)" error={paymentAmountError}>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={paymentForm.amountEuros}
                  aria-invalid={Boolean(paymentAmountError)}
                  onChange={(event) => {
                    setPaymentAmountError(undefined);
                    setPaymentForm((current) => ({ ...current, amountEuros: event.target.value }));
                  }}
                />
              </Field>
              <Field label="Notiz">
                <input value={paymentForm.note} onChange={(event) => setPaymentForm((current) => ({ ...current, note: event.target.value }))} />
              </Field>
              <button className="secondary-button year-payment-save" type="button" onClick={() => void savePayment()}>
                <Plus size={17} /> Überweisung speichern
              </button>
            </div>
            {yearPayments.length === 0 ? <p className="muted">Noch keine Überweisungen erfasst.</p> : (
              <div className="year-payment-list" role="list" aria-label={`Überweisungen ${year}`}>
                {yearPayments.map((payment) => (
                  <div key={payment.id} className="year-payment-row" role="listitem">
                    <span className="year-payment-date">{splitTripDateLabel(payment.date).date}</span>
                    <span className="year-payment-note">{payment.note}</span>
                    <strong>{formatEuroCents(payment.amountCents)}</strong>
                    <button className="icon-button danger-icon-button" type="button" title="Überweisung löschen" aria-label="Überweisung löschen" onClick={() => void removePayment(payment)}>
                      <Trash size={17} />
                    </button>
                  </div>
                ))}
                <div className="year-payment-row year-payment-sum">
                  <span />
                  <span>Überwiesen</span>
                  <strong>{formatEuroCents(summary.paidCents)}</strong>
                  <span />
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="panel year-differential" aria-labelledby="year-differential-heading">
          <h2 id="year-differential-heading" className="trip-entry-heading"><Receipt size={18} weight="duotone" aria-hidden="true" />Differenz &amp; Werbungskosten</h2>
          <div className="year-differential-share">
            <div
              className="trip-cost-bar"
              role="img"
              aria-label={`Differenz Diäten ${formatEuroCents(summary.perDiemDifferentialCents)}, Werbungskosten Fahrtkosten ${formatEuroCents(summary.transportDifferentialCents)}, Werbungskosten Sonstiges ${formatEuroCents(summary.otherCostsDifferentialCents)}`}
            >
              <span className="trip-cost-swatch-per-diem" style={{ width: `${differentialShares.perDiem}%` }} />
              <span className="trip-cost-swatch-travel" style={{ width: `${differentialShares.travel}%` }} />
              <span className="trip-cost-swatch-other" style={{ width: `${differentialShares.other}%` }} />
            </div>
            <div className="year-legend" aria-hidden="true">
              <span><i className="trip-cost-swatch trip-cost-swatch-per-diem" />Diäten</span>
              <span><i className="trip-cost-swatch trip-cost-swatch-travel" />Fahrtkosten</span>
              <span><i className="trip-cost-swatch trip-cost-swatch-other" />Sonstiges</span>
            </div>
          </div>
          <table className="year-differential-table">
            <caption className="sr-only">Differenz und Werbungskosten {year} in EUR</caption>
            <thead>
              <tr><th scope="col"><span className="sr-only">Posten</span></th><th scope="col">Gesamt</th><th scope="col">davon offen</th></tr>
            </thead>
            <tbody>
              {differentialRow("Differenz Diäten", summary.perDiemDifferentialCents, summary.openPerDiemDifferentialCents)}
              {differentialRow("Werbungskosten Fahrtkosten", summary.transportDifferentialCents, summary.openTransportDifferentialCents)}
              {differentialRow("Werbungskosten Sonstiges", summary.otherCostsDifferentialCents, summary.openOtherCostsDifferentialCents)}
            </tbody>
            <tfoot>
              {differentialRow("Differenz gesamt", summary.differentialCents, summary.openDifferentialCents, "year-differential-total")}
            </tfoot>
          </table>
          <span className="year-differential-unit">Beträge in EUR</span>
        </section>
      </div>

      <section className="panel year-months" aria-labelledby="year-months-heading">
        <div className="year-months-head">
          <h2 id="year-months-heading" className="trip-entry-heading"><ChartBar size={18} weight="duotone" aria-hidden="true" />Monate {year}</h2>
          {months.length > 0 ? (
            <div className="year-legend" aria-hidden="true">
              <span><i className="year-legend-swatch is-done" />erledigt</span>
              <span><i className="year-legend-swatch is-open" />offen</span>
            </div>
          ) : null}
        </div>
        {months.length === 0 ? <p className="muted">Keine Reisen in diesem Jahr.</p> : (
          <table className="year-months-table">
            <caption className="sr-only">Reisen je Monat {year}</caption>
            <thead>
              <tr>
                <th scope="col">Monat</th>
                <th scope="col" className="is-number">Reisen</th>
                <th scope="col" className="is-number year-col-duration">Dauer</th>
                <th scope="col" className="is-number year-col-km">Kilometer</th>
                <th scope="col" className="is-number">Reisekosten</th>
                <th scope="col" className="is-number">Differenz</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {months.map((month) => {
                const monthStatus = month.oldestOpenDate ? tripSubmissionStatus(month.oldestOpenDate, today) : null;
                const monthLate = Boolean(monthStatus && monthStatus.level !== "ok");
                const doneCents = month.totalCents - month.openTotalCents;
                return (
                  <tr key={month.monthKey} className={month.count === 0 ? "is-zero" : undefined}>
                    <th scope="row">{formatTripMonthName(month.month)}</th>
                    <td className="is-number">{month.count}</td>
                    <td className="is-number year-col-duration">{formatMinutes(month.durationMinutes)}</td>
                    <td className="is-number year-col-km">{formatKilometers(month.kilometers)}</td>
                    <td className="is-number">
                      <span className="year-month-cost">
                        <span className="year-share-bar" aria-hidden="true">
                          {maxMonthCents > 0 ? <span className="is-done" style={{ width: `${(Math.max(doneCents, 0) / maxMonthCents) * 100}%` }} /> : null}
                          {maxMonthCents > 0 ? <span className="is-open" style={{ width: `${(Math.max(month.openTotalCents, 0) / maxMonthCents) * 100}%` }} /> : null}
                        </span>
                        <span>{formatEuroCents(month.totalCents)}</span>
                      </span>
                    </td>
                    <td className="is-number">{formatEuroCents(month.differentialCents)}</td>
                    <td>
                      {month.openCount > 0 ? (
                        <span className={`year-status-badge${monthLate ? " is-late" : ""}`}>{monthLate ? <span aria-hidden="true">!</span> : null}{month.openCount} offen</span>
                      ) : month.count > 0 ? (
                        <span className="year-status-done"><Check size={15} weight="bold" aria-hidden="true" />erledigt</span>
                      ) : "–"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Summe</th>
                <td className="is-number">{summary.count}</td>
                <td className="is-number year-col-duration">{formatMinutes(summary.durationMinutes)}</td>
                <td className="is-number year-col-km">{formatKilometers(summary.kilometers)}</td>
                <td className="is-number">{formatEuroCents(summary.totalCents)}</td>
                <td className="is-number">{formatEuroCents(summary.differentialCents)}</td>
                <td>{summary.openCount > 0 ? <span className={`year-status-badge${oldestOpenLate ? " is-late" : ""}`}>{summary.openCount} offen</span> : null}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </section>
  );
}

function TripDeadlineAlert({ trips, today }: { trips: Trip[]; today: string }) {
  const lateOpenTrips = trips
    .filter((trip) => !trip.done && (tripSubmissionStatus(trip.date, today)?.level ?? "ok") !== "ok")
    .sort((left, right) => left.date.localeCompare(right.date));
  const trip = lateOpenTrips[0];
  const status = trip ? tripSubmissionStatus(trip.date, today) : null;
  if (!trip || !status) return null;
  const moreCount = lateOpenTrips.length - 1;
  const overdue = status.level === "overdue";
  const deadline = splitTripDateLabel(status.deadline).date;
  const deadlineText = overdue
    ? `Frist am ${deadline} abgelaufen.`
    : status.daysLeft === 0
      ? `Frist endet heute (${deadline}).`
      : `Frist endet am ${deadline} – noch ${status.daysLeft} ${status.daysLeft === 1 ? "Tag" : "Tage"}.`;
  const moreText = moreCount > 0 ? ` Dazu ${moreCount} weitere offene ${moreCount === 1 ? "Reise" : "Reisen"} über 5 Monate.` : "";

  return (
    <div className={`deadline-alert${overdue ? " is-overdue" : ""}`} role="alert">
      <span className="deadline-alert-mark" aria-hidden="true">!</span>
      <div>
        <strong>{overdue ? "Abgabefrist für offene Reise überschritten" : "Älteste offene Reise ist über 5 Monate alt"}</strong>
        <p>Reise vom {splitTripDateLabel(trip.date).date}{trip.reason.trim() ? ` (${trip.reason.trim()})` : ""} · Reiserechnungen müssen innerhalb von 6 Monaten abgegeben werden. {deadlineText}{moreText}</p>
      </div>
    </div>
  );
}

function OpenTripsDialog({ trips, filesByTripId, municipalities, showToast, onPreviewFile, onDownloadFile, onClose, onDone }: { trips: Trip[]; filesByTripId: Map<string, TripFile[]>; municipalities: Municipality[]; showToast: ShowToast; onPreviewFile: (file: TripFile) => void; onDownloadFile: (file: TripFile) => void; onClose: () => void; onDone: (trip: Trip) => Promise<unknown> }) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <ModalOverlay labelledBy="open-trips-dialog-title" onClose={onClose}>
      <div className="trip-file-modal-card open-trips-dialog" onClick={(event) => event.stopPropagation()}>
        <OpenTripsWorklist trips={trips} filesByTripId={filesByTripId} municipalities={municipalities} showToast={showToast} onPreviewFile={onPreviewFile} onDownloadFile={onDownloadFile} onClose={onClose} onDone={onDone} />
      </div>
    </ModalOverlay>
  );
}

function OpenTripsWorklist({ trips, filesByTripId, municipalities, showToast, onPreviewFile, onDownloadFile, onClose, onDone }: { trips: Trip[]; filesByTripId: Map<string, TripFile[]>; municipalities: Municipality[]; showToast: ShowToast; onPreviewFile: (file: TripFile) => void; onDownloadFile: (file: TripFile) => void; onClose: () => void; onDone: (trip: Trip) => Promise<unknown> }) {
  const openTrips = sortedOpenTrips(trips);
  const activeTrip = openTrips[0];
  const activeTripFiles = activeTrip ? filesByTripId.get(activeTrip.id) ?? [] : [];
  const initialTripCount = useRef(openTrips.length);
  const [copiedFieldKeys, setCopiedFieldKeys] = useState<Set<string>>(() => new Set());
  const completedTripCount = Math.max(0, initialTripCount.current - openTrips.length);
  const progressValue = activeTrip ? completedTripCount + 1 : initialTripCount.current;

  useEffect(() => {
    setCopiedFieldKeys(new Set());
  }, [activeTrip?.id]);

  async function copyValue(value: string, fieldKey: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedFieldKeys((previous) => new Set(previous).add(fieldKey));
      showToast("Wert kopiert.");
    } catch {
      showToast("Kopieren nicht möglich.");
    }
  }

  const copyFields = activeTrip ? openTripFields(activeTrip, municipalities) : [];

  return (
    <div className="open-trips-worklist">
      <header className="open-trips-dialog-header">
        <div className="open-trips-dialog-title">
          <span id="open-trips-dialog-title" className="section-label">Offene Reisekosten abarbeiten</span>
          <div className="open-trips-progress-line">
            <strong>{openTrips.length} offen</strong>
            <span>{progressValue} von {initialTripCount.current}</span>
          </div>
          <div className="open-trips-progress" role="progressbar" aria-label="Fortschritt" aria-valuemin={0} aria-valuemax={initialTripCount.current} aria-valuenow={completedTripCount}>
            <span style={{ transform: `scaleX(${initialTripCount.current ? completedTripCount / initialTripCount.current : 1})` }} />
          </div>
        </div>
        <button className="icon-button" type="button" title="Abarbeitung schließen" aria-label="Abarbeitung schließen" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      {!activeTrip ? <div className="open-trips-sheet-body"><p className="open-trip-empty muted">Keine offenen Reisekosten vorhanden.</p></div> : null}
      {activeTrip ? (
        <>
          <article className={`open-trips-sheet-body ${isTripIncomplete(activeTrip) ? "trip-row-incomplete" : ""}`}>
          <div className="open-trip-active-heading">
            <div>
              <strong>{formatDateKey(activeTrip.date)} · {activeTrip.reason || "Ohne Grund"}</strong>
              <span className="trip-badges">{isTripIncomplete(activeTrip) ? <em>Unvollständig</em> : null}<em>Offen</em></span>
            </div>
          </div>
          <div className="open-trip-sections">
            {openTripCopyGroups.map((group) => {
              const groupFields = copyFields.filter((field) => field.group === group.key);
              if (groupFields.length === 0 && group.key !== "costs") return null;
              const GroupIcon = group.icon;
              return (
                <section key={group.key} className="open-trip-data-section" aria-labelledby={`open-trip-section-${group.key}`}>
                  <h3 id={`open-trip-section-${group.key}`}><GroupIcon size={18} weight="duotone" aria-hidden="true" />{group.title}</h3>
                  {group.key === "costs" ? (
                    <div className="open-trip-data-row">
                      <Car size={18} weight="duotone" aria-hidden="true" />
                      <span>Fahrtkostenart</span>
                      <strong>{TRANSPORT_LABELS[activeTrip.transportType]}</strong>
                      <span className="open-trip-row-action" aria-hidden="true" />
                    </div>
                  ) : null}
                  {group.key === "costs" && activeTrip.transportType === "oeffi-zuschuss" ? (
                    <p className="open-trip-ticket-note">Ticketpreis ist der Einzelpreis je Richtung; Hin- und Rückreise werden mit diesem Preis gerechnet.</p>
                  ) : null}
                  {groupFields.map((field) => {
                    const fieldKey = `${activeTrip.id}:${field.label}`;
                    const copied = copiedFieldKeys.has(fieldKey);
                    return (
                      <div key={field.label} className={`open-trip-data-row ${field.ready ? "" : "copy-field-missing"} ${copied ? "copy-field-copied" : ""} copy-field-${field.layout}`}>
                        <GroupIcon size={18} weight="duotone" aria-hidden="true" />
                        <span>{field.label}{field.unit ? ` · ${field.unit}` : ""}</span>
                        <strong className="open-trip-field-value">{field.value || "Nicht kopierfertig"}</strong>
                        <button className="icon-button open-trip-row-action" type="button" title={copied ? `${field.label} kopiert` : `${field.label} kopieren`} aria-label={copied ? `${field.label} kopiert` : `${field.label} kopieren`} disabled={!field.ready} onClick={() => void copyValue(field.value, fieldKey)}>
                          {copied ? <CheckCircle size={16} weight="fill" /> : <Copy size={16} />}
                        </button>
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>
          <section className="open-trip-data-section open-trip-evidence" aria-labelledby="open-trip-section-evidence">
            <h3 id="open-trip-section-evidence"><Receipt size={18} weight="duotone" aria-hidden="true" />Nachweise</h3>
            <div className="open-trip-data-row open-trip-evidence-count">
              <Receipt size={18} weight="duotone" aria-hidden="true" />
              <span>Screenshots / Nachweise</span>
              <strong>{activeTripFiles.length}</strong>
              <span className="open-trip-row-action" aria-hidden="true" />
            </div>
            {activeTripFiles.length === 0 ? <p className="muted">Keine Screenshots gespeichert.</p> : null}
            {activeTripFiles.map((file) => (
              <div key={file.id} className="trip-evidence-item">
                <button className="trip-evidence-preview-button" type="button" onClick={() => onPreviewFile(file)}>
                  <img src={file.dataUrl} alt="" />
                  <span>
                    <strong>{tripEvidenceFileName(file, activeTrip.date, activeTripFiles)}</strong>
                    <small>{tripFileTypeLabel(file.type)} · {formatFileSize(file.size)}</small>
                  </span>
                </button>
                <div className="trip-evidence-actions">
                  <button className="secondary-button" type="button" onClick={() => onPreviewFile(file)}>
                    Anzeigen
                  </button>
                  <button className="secondary-button" type="button" onClick={() => onDownloadFile(file)}>
                    <DownloadSimple size={17} />
                    Herunterladen
                  </button>
                </div>
              </div>
            ))}
          </section>
          </article>
          <footer className="open-trips-dialog-footer">
            <div><span>Gesamtbetrag</span><strong>{formatEuroCents(calculateTripTotalCents(activeTrip))}</strong></div>
            <button className="secondary-button" type="button" onClick={() => void onDone(activeTrip)}>
            <CheckCircle size={17} /> Als erledigt markieren
            </button>
          </footer>
        </>
      ) : null}
    </div>
  );
}

function MunicipalityPicker({ municipalities, municipalityError, initialQuery, onPick, onClose }: { municipalities: Municipality[]; municipalityError: string | null; initialQuery: string; onPick: (municipality: Municipality) => void; onClose: () => void }) {
  const [query, setQuery] = useState(initialQuery);
  const normalizedQuery = municipalitySearchText({ code: "", name: query });
  const filtered = normalizedQuery
    ? municipalities.filter((municipality) => municipalitySearchText(municipality).includes(normalizedQuery)).slice(0, 80)
    : municipalities.slice(0, 80);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <ModalOverlay labelledBy="municipality-picker-title" onClose={onClose}>
      <div className="trip-file-modal-card municipality-picker" onClick={(event) => event.stopPropagation()}>
        <div className="panel-heading">
          <div>
            <span id="municipality-picker-title" className="section-label">Ortschaft suchen</span>
            {municipalityError ? <p className="muted">{municipalityError}</p> : null}
          </div>
          <button className="icon-button" type="button" title="Schließen" aria-label="Schließen" onClick={onClose}><X size={18} /></button>
        </div>
        <Field label="Ortschaft, Gemeinde, PLZ oder GKZ">
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} />
        </Field>
        <div className="municipality-list">
          {filtered.length === 0 ? <p className="muted">Keine Ortschaft gefunden.</p> : null}
          {filtered.map((municipality, index) => (
            <button key={`${municipality.code}-${municipality.localityName ?? municipality.name}-${municipality.postalCodes ?? ""}-${index}`} type="button" className="municipality-row" onClick={() => onPick(municipality)}>
              <span>
                <strong>{municipality.localityName ?? municipality.name}</strong>
                <small>{municipality.postalCodes ? `${municipality.postalCodes} · ` : ""}{municipality.name}</small>
              </span>
              <code>{municipality.code}</code>
            </button>
          ))}
        </div>
      </div>
    </ModalOverlay>
  );
}

function DestinationPicker({
  destinations,
  municipalities,
  municipalityError,
  currentDestination,
  currentMunicipalityCode,
  onSave,
  onDelete,
  onPick,
  onClose
}: {
  destinations: SavedDestination[];
  municipalities: Municipality[];
  municipalityError: string | null;
  currentDestination: string;
  currentMunicipalityCode: string;
  onSave: (destination: Omit<SavedDestination, "id" | "createdAt" | "updatedAt"> & { id?: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onPick: (destination: SavedDestination) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<SavedDestination | null>(null);
  const [form, setForm] = useState({ name: "", address: "", municipalityCode: "" });
  const filtered = destinations.filter((destination) => `${destination.name} ${destination.address}`.toLowerCase().includes(query.trim().toLowerCase()));
  const trimmedCurrentDestination = currentDestination.trim();
  const currentDestinationSaved = Boolean(trimmedCurrentDestination) && destinations.some((destination) => destination.address.trim() === trimmedCurrentDestination);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function edit(destination: SavedDestination) {
    setEditing(destination);
    setForm({ name: destination.name, address: destination.address, municipalityCode: destination.municipalityCode ?? "" });
  }

  async function save() {
    if (!form.name.trim() || !form.address.trim()) return;
    await onSave({ id: editing?.id, name: form.name, address: form.address, municipalityCode: form.municipalityCode || undefined });
    setEditing(null);
    setForm({ name: "", address: "", municipalityCode: "" });
  }

  function updateAddress(address: string) {
    const municipality = findMunicipalityForAddress(address, municipalities);
    setForm((current) => ({ ...current, address, municipalityCode: municipality?.code ?? current.municipalityCode }));
  }

  function importCurrentDestination() {
    const draft = destinationImportDraft(currentDestination, currentMunicipalityCode, municipalities);
    if (!draft) return;
    setEditing(null);
    setForm(draft);
  }

  return (
    <ModalOverlay labelledBy="destination-picker-title" onClose={onClose}>
      <div className="trip-file-modal-card destination-picker" onClick={(event) => event.stopPropagation()}>
        <div className="panel-heading">
          <div>
            <span id="destination-picker-title" className="section-label">Zieladressen</span>
            {municipalityError ? <p className="muted">{municipalityError}</p> : null}
          </div>
          <button className="icon-button" type="button" title="Schließen" aria-label="Schließen" onClick={onClose}><X size={18} /></button>
        </div>
        <Field label="Suche"><input value={query} onChange={(event) => setQuery(event.target.value)} /></Field>
        {trimmedCurrentDestination ? (
          currentDestinationSaved ? (
            <button className="secondary-button destination-import-button" type="button" disabled>
              <CheckCircle size={17} /> Bereits gespeichert
            </button>
          ) : (
            <button className="secondary-button destination-import-button" type="button" onClick={importCurrentDestination}>
              <MapPin size={17} /> Adresse übernehmen
            </button>
          )
        ) : null}
        <div className="form-grid">
          <Field label="Name"><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
          <Field label="Adresse"><input value={form.address} onChange={(event) => updateAddress(event.target.value)} /></Field>
          <Field label="Gemeindekennzahl">
            <input list="municipalities" value={form.municipalityCode} onChange={(event) => setForm({ ...form, municipalityCode: event.target.value })} />
            <datalist id="municipalities">
              {municipalities.map((municipality) => <option key={municipality.code} value={municipality.code}>{municipality.name}</option>)}
            </datalist>
          </Field>
          <button className="secondary-button destination-save-button" type="button" onClick={() => void save()}>
            <Plus size={17} /> {editing ? "Aktualisieren" : "Anlegen"}
          </button>
        </div>
        <div className="destination-list">
          {filtered.length === 0 ? <p className="muted">Keine Zieladresse gefunden.</p> : null}
          {filtered.map((destination) => (
            <article key={destination.id} className="destination-row">
              <button type="button" onClick={() => onPick(destination)}>
                <strong>{destination.name}</strong>
                <span>{destination.address}</span>
                {destination.municipalityCode ? <small>GKZ {destination.municipalityCode}</small> : null}
              </button>
              <div className="trip-actions">
                <button className="icon-button" type="button" title="Bearbeiten" aria-label="Bearbeiten" onClick={() => edit(destination)}><PencilSimple size={16} /></button>
                <button className="icon-button" type="button" title="Löschen" aria-label="Löschen" onClick={() => void onDelete(destination.id)}><Trash size={16} /></button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </ModalOverlay>
  );
}

export function destinationImportDraft(destination: string, municipalityCode: string, municipalities: Municipality[]) {
  const address = destination.trim();
  if (!address) return null;
  const municipality = municipalityCode.trim() || findMunicipalityForAddress(address, municipalities)?.code || "";
  const name = address.split(",").map((part) => part.trim()).find(Boolean) || address;
  return { name, address, municipalityCode: municipality };
}

export function automaticDestinationDraft(destination: string, reason: string, municipalityCode: string, destinations: Pick<SavedDestination, "address">[], municipalities: Municipality[]) {
  const address = destination.trim();
  const trimmedReason = reason.trim();
  if (!address || !trimmedReason) return null;
  if (destinations.some((savedDestination) => savedDestination.address.trim() === address)) return null;
  const municipality = municipalityCode.trim() || findMunicipalityForAddress(address, municipalities)?.code || "";
  return { name: `(${trimmedReason})`, address, municipalityCode: municipality };
}

function WeekTimeline({
  week,
  selectedDate,
  currentDate,
  nowMinutes,
  weeklyTargetMinutes,
  absencesByDate,
  onSelectDate,
  onWeekChange,
  onThisWeek
}: {
  week: ReturnType<typeof calculateWeek>;
  selectedDate: string;
  currentDate: string;
  nowMinutes: number;
  weeklyTargetMinutes: number;
  absencesByDate?: Map<string, PlannedAbsence>;
  onSelectDate: (date: string) => void;
  onWeekChange: (offsetDays: number) => void;
  onThisWeek: () => void;
}) {
  const isCurrentWeek = startOfIsoWeek(currentDate) === week.weekStart;
  const completedDelta = completedWeekDelta(week);
  const lines = week.days.map((day) => ({ day, line: weekLine(day.entry, day.calculation, day.date, currentDate, nowMinutes) }));
  const hasRunningDay = lines.some(({ line }) => line.kind === "running");
  const shownWorkedMinutes = lines.reduce((sum, { day, line }) => (line.kind === "complete" || line.kind === "running" ? sum + day.calculation.netMinutes : sum), 0);

  return (
    <section className="panel week-card" aria-label="Wochenübersicht">
      <div className="week-card-heading">
        <span className="section-label">Woche {isoWeekNumber(week.weekStart)} · {formatWeekRange(week.weekStart)}</span>
        <div className="week-nav">
          <button type="button" className="secondary-button week-nav-step" aria-label="Vorwoche" onClick={() => onWeekChange(-7)}><CaretLeft size={18} weight="bold" /></button>
          <button type="button" className="secondary-button" disabled={isCurrentWeek} onClick={onThisWeek}>Diese Woche</button>
          <button type="button" className="secondary-button week-nav-step" aria-label="Folgewoche" onClick={() => onWeekChange(7)}><CaretRight size={18} weight="bold" /></button>
        </div>
      </div>
      <div className="week-grid">
        <div className="week-line week-line-head" aria-hidden="true">
          <span>Tag</span>
          <span className="week-col-time">Zeit</span>
          <span className="week-col-lane week-scale">{TIMELINE_HOUR_LABELS.map((label) => <span key={label}>{label}</span>)}</span>
          <span>Ist</span>
          <span>Saldo</span>
          <span />
        </div>
        {lines.map(({ day, line }) => {
          const selected = day.date === selectedDate;
          const absence = absencesByDate?.get(day.date);
          const startTime = day.entry?.startTime ?? "";
          const timeLabel = line.kind === "empty" ? "–" : line.kind === "complete" ? `${startTime}–${day.entry?.endTime ?? ""}` : line.kind === "running" ? `${startTime}–läuft` : `${startTime}–offen`;
          const tone = deltaTone(day.calculation.deltaMinutes);
          return (
            <button key={day.date} type="button" className={`week-line week-line-${line.kind}${selected ? " is-selected" : ""}`} aria-pressed={selected} onClick={() => onSelectDate(day.date)}>
              <span className="week-col-day">{formatShortDayLabel(day.date)}</span>
              <span className="week-col-time">{timeLabel}</span>
              {absence && line.kind === "empty" ? (
                <span className="week-col-lane week-lane week-lane-absence">
                  <span className={`week-absence is-${absence.type} is-${absence.status}`}>
                    <span className={`absence-letter is-${absence.type}`} aria-hidden="true">{ABSENCE_TYPE_LETTERS[absence.type]}</span>
                    {ABSENCE_TYPE_LABELS[absence.type]} {absence.status === "booked" ? "gebucht" : absence.status === "requested" ? "beantragt" : "geplant"}
                  </span>
                </span>
              ) : (
                <span className="week-col-lane week-lane" aria-hidden="true"><WeekLaneBar line={line} /></span>
              )}
              <span className="week-col-hours">{line.kind === "empty" || line.kind === "missing-end" ? "–" : formatMinutes(day.calculation.netMinutes)}</span>
              <span className="week-col-saldo">
                {line.kind === "complete" ? <span className={`week-pill week-pill-${tone}`}>{formatSignedMinutes(day.calculation.deltaMinutes)}</span> : null}
                {line.kind === "running" ? <span className="week-running">bis {day.calculation.targetEndTime}</span> : null}
                {line.kind === "missing-end" ? <span className="week-missing"><Warning size={15} weight="duotone" />fehlt</span> : null}
                {line.kind === "empty" ? "–" : null}
              </span>
              <CaretRight className="week-line-caret" size={14} weight="bold" aria-hidden="true" />
            </button>
          );
        })}
        <div className="week-line week-line-total">
          <span>Summe</span>
          <span className="week-col-time">Soll {formatMinutes(weeklyTargetMinutes)}</span>
          <span className="week-col-lane week-legend">
            {hasRunningDay ? (
              <>
                <span><i className="week-legend-solid" />gearbeitet</span>
                <span><i className="week-legend-planned" />geplant bis Feierabend</span>
              </>
            ) : null}
          </span>
          <span className="week-col-hours">{formatMinutes(shownWorkedMinutes)}</span>
          <span className="week-col-saldo"><span className={`week-pill week-pill-${deltaTone(completedDelta)}`}>{formatSignedMinutes(completedDelta)}</span></span>
          <span />
        </div>
      </div>
    </section>
  );
}

function WeekLaneBar({ line }: { line: WeekLine }) {
  if (line.kind === "empty" || line.startMinutes === undefined) return null;
  const start = timelinePercent(line.startMinutes);
  if (line.kind === "complete" && line.endMinutes !== undefined) {
    return <span className="week-bar" style={{ left: `${start}%`, width: `${Math.max(timelinePercent(line.endMinutes) - start, 0.8)}%` }} />;
  }
  const solidEnd = line.kind === "running" && line.endMinutes !== undefined ? timelinePercent(line.endMinutes) : start;
  const plannedEnd = line.plannedEndMinutes !== undefined ? timelinePercent(line.plannedEndMinutes) : solidEnd;
  return (
    <>
      <span className={`week-bar${line.kind === "missing-end" ? " week-bar-missing" : ""}`} style={{ left: `${start}%`, width: `${Math.max(solidEnd - start, 0.8)}%` }} />
      {plannedEnd > solidEnd ? <span className="week-bar-planned" style={{ left: `${solidEnd}%`, width: `${plannedEnd - solidEnd}%` }} /> : null}
      {line.kind === "running" ? <span className="week-now" style={{ left: `${solidEnd}%` }} /> : null}
    </>
  );
}

function DaySummary({
  day,
  isToday,
  startTime,
  targetMinutes,
  startPreview
}: {
  day: ReturnType<typeof calculateDay>;
  isToday: boolean;
  startTime?: string;
  targetMinutes: number;
  startPreview: { startTime: string; endTime: string | null } | null;
}) {
  const emptyTime = "--:--";
  const progress = day.hasStart ? clampProgress(targetMinutes > 0 ? day.netMinutes / targetMinutes : 0) : 0;
  let value = day.targetEndTime ?? emptyTime;
  let valueMuted = false;
  let side: ReactNode;
  let scaleStart = startTime ?? emptyTime;
  let scaleMiddle: ReactNode;
  let scaleEnd = day.targetEndTime ?? emptyTime;
  let marker = false;

  if (!day.hasStart) {
    value = startPreview?.endTime ?? emptyTime;
    valueMuted = true;
    side = <span className="day-summary-side day-summary-side-muted">{startPreview?.endTime ? `bei Beginn ${startPreview.startTime}` : `Soll ${formatMinutes(targetMinutes)}`}</span>;
    scaleStart = emptyTime;
    scaleMiddle = "noch kein Dienstbeginn";
    scaleEnd = startPreview?.endTime ?? emptyTime;
  } else if (day.hasEnd) {
    value = day.effectiveEndTime ?? emptyTime;
    side = <span className={`day-summary-side day-summary-side-${deltaTone(day.deltaMinutes)}`}>{formatSignedMinutes(day.deltaMinutes)}</span>;
    scaleMiddle = `${formatMinutes(day.netMinutes)} gearbeitet`;
    scaleEnd = day.effectiveEndTime ?? emptyTime;
  } else if (!isToday) {
    side = <span className="day-summary-side week-missing"><Warning size={16} weight="duotone" />Dienstende fehlt</span>;
    scaleMiddle = "Soll-Ende";
  } else {
    const remainingMinutes = Math.max(targetMinutes - day.netMinutes, 0);
    side = <span className="day-summary-side">{remainingMinutes > 0 ? `noch ${formatMinutes(remainingMinutes)}` : `${formatSignedMinutes(day.deltaMinutes)} über Soll`}</span>;
    scaleMiddle = `jetzt ${day.effectiveEndTime} · ${formatMinutes(day.netMinutes)}`;
    marker = true;
  }

  return (
    <div className="day-summary">
      <span className="day-summary-label">Feierabend um</span>
      <div className="day-summary-main">
        <strong className={valueMuted ? "day-summary-value-muted" : undefined}>{value}</strong>
        {side}
      </div>
      <DayProgress progress={progress} marker={marker} />
      <div className="day-summary-scale">
        <span>{scaleStart}</span>
        <span className="day-summary-now">{scaleMiddle}</span>
        <span>{scaleEnd}</span>
      </div>
    </div>
  );
}

function DayProgress({ progress, marker = false }: { progress: number; marker?: boolean }) {
  return (
    <div className="day-progress" role="img" aria-label={`${Math.round(progress * 100)} Prozent der Sollzeit`}>
      <span className="day-progress-fill" style={{ width: `${progress * 100}%` }} />
      {marker ? <span className="day-progress-marker" style={{ left: `${progress * 100}%` }} /> : null}
    </div>
  );
}

function Header({ eyebrow, title, description }: { eyebrow: string; title: string; description?: string }) {
  return (
    <header className="page-header">
      <span>{eyebrow}</span>
      <h1>{title}</h1>
      {description ? <p>{description}</p> : null}
    </header>
  );
}

export function yearFromUrlParam(yearParam: string | undefined, fallbackYear = currentYear()): number {
  if (!yearParam || !/^\d{4}$/.test(yearParam)) return fallbackYear;
  return Number(yearParam);
}

export function tripYearOptions(trips: Pick<Trip, "date">[], fallbackYear = currentYear(), selectedYear?: number): number[] {
  const years = new Set<number>([fallbackYear]);
  if (selectedYear !== undefined) years.add(selectedYear);

  trips.forEach((trip) => {
    const match = /^(\d{4})-/.exec(trip.date);
    if (match) years.add(Number(match[1]));
  });

  return Array.from(years).sort((left, right) => right - left);
}

export function pointYearOptions(auditCases: Pick<AuditPointCase, "submissionMonth">[], usoCases: Pick<UsoCase, "submissionMonth">[], otherMeasures: Pick<OtherMeasure, "submissionMonth">[] = [], fallbackYear = currentYear(), selectedYear?: number): number[] {
  const years = new Set<number>([fallbackYear]);
  if (selectedYear !== undefined) years.add(selectedYear);

  [...auditCases, ...usoCases, ...otherMeasures].forEach((pointCase) => {
    const match = /^(\d{4})-/.exec(pointCase.submissionMonth);
    if (match) years.add(Number(match[1]));
  });

  return Array.from(years).sort((left, right) => right - left);
}

type MetricProgress = {
  value: number;
  overflow?: number;
  tone?: "default" | "warning" | "vacation";
};

function Metric({ title, value, detail, editableDetail, onDetailDoubleClick, icon, action, tone = "default", progress, progressBar, children }: { title: string; value: string; detail: string; editableDetail?: React.ReactNode; onDetailDoubleClick?: () => void; icon?: React.ReactNode; action?: React.ReactNode; tone?: "default" | "warning" | "danger"; progress?: MetricProgress; progressBar?: React.ReactNode; children?: React.ReactNode }) {
  const progressValue = progress ? clampProgress(progress.value) : 0;
  const overflowValue = progress?.overflow ? clampProgress(progress.overflow) : 0;

  return (
    <article className={`metric metric-${tone}`}>
      <div className="metric-title">{icon}{title}</div>
      <strong>{value}</strong>
      {progress ? (
        <div className={`metric-progress metric-progress-${progress.tone ?? "default"}`} aria-label={`${title}: ${Math.round(progressValue * 100)} Prozent`}>
          {overflowValue > 0 ? <span className="metric-progress-overflow" style={{ width: `${overflowValue * 100}%` }} /> : null}
          <span className="metric-progress-track">
            <span className="metric-progress-fill" style={{ width: `${progressValue * 100}%` }} />
          </span>
        </div>
      ) : progressBar ? (
        <div className="metric-progress metric-progress-plan">{progressBar}</div>
      ) : null}
      <div className="metric-footer">
        <p onDoubleClick={onDetailDoubleClick} className={onDetailDoubleClick ? "metric-editable-detail" : undefined}>{editableDetail ?? detail}</p>
        {action}
      </div>
      {children}
    </article>
  );
}

function Notice({ title, text, action, tone = "success" }: { title: string; text: string; action?: React.ReactNode; tone?: "success" | "warning" | "danger" }) {
  return (
    <div className={`notice notice-${tone}`}>
      <Warning size={20} weight="duotone" />
      <div><strong>{title}</strong><p>{text}</p>{action}</div>
    </div>
  );
}

function ModalOverlay({ labelledBy, onClose, children }: { labelledBy: string; onClose: () => void; children: React.ReactNode }) {
  const pointerDownStartedOnBackdrop = useRef(false);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    pointerDownStartedOnBackdrop.current = event.target === event.currentTarget;
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (pointerDownStartedOnBackdrop.current && event.target === event.currentTarget) {
      onClose();
    }
    pointerDownStartedOnBackdrop.current = false;
  }

  return (
    <div
      className="trip-file-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {children}
    </div>
  );
}

function ToastStack({ toasts, onRemove }: { toasts: Toast[]; onRemove: (id: string) => void }) {
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} onRemove={onRemove} />)}
    </div>
  );
}

function ToastItem({ toast, onRemove }: { toast: Toast; onRemove: (id: string) => void }) {
  useEffect(() => {
    const timeout = window.setTimeout(() => onRemove(toast.id), 4000);
    return () => window.clearTimeout(timeout);
  }, [toast.id, onRemove]);

  return (
    <div className="toast" role="status">
      <strong>Status</strong>
      <span>{toast.text}</span>
    </div>
  );
}

function Field({ label, children, error, missing = false, className = "" }: { label: string; children: React.ReactNode; error?: string; missing?: boolean; className?: string }) {
  return (
    <label className={`field ${missing ? "is-missing" : ""} ${className}`.replace(/\s+/g, " ").trim()}>
      <span>{label}{missing ? <em className="field-missing">fehlt</em> : null}</span>
      {children}
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}

export function WorkTimeField({
  id,
  label,
  value,
  placeholder,
  error,
  preferredTime,
  extraQuickTimes = [],
  reserveQuickRow = false,
  onChange,
  onBlur,
  onPreferredTime
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  error?: string;
  preferredTime: string | null;
  extraQuickTimes?: Array<{ value: string; label: string; ariaLabel: string }>;
  reserveQuickRow?: boolean;
  onChange: (value: string) => void;
  onBlur: (value: string) => void;
  onPreferredTime: (value: string) => void;
}) {
  return (
    <div className="field work-time-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        placeholder={placeholder}
        value={value}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => onBlur(event.target.value)}
      />
      {preferredTime || extraQuickTimes.length || reserveQuickRow ? (
        <div className="time-quick-row">
          {preferredTime ? (
            <button
              className="time-quick-select time-quick-select-preferred"
              type="button"
              aria-label={`${preferredTime} als ${label} eintragen`}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => onPreferredTime(preferredTime)}
            >
              <PushPin size={14} weight="fill" aria-hidden="true" />
              <b>{preferredTime}</b>
              <span>bevorzugt</span>
            </button>
          ) : null}
          {extraQuickTimes.map((option) => (
            <button
              key={option.value}
              className="time-quick-select time-quick-select-target"
              type="button"
              aria-label={option.ariaLabel}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => onPreferredTime(option.value)}
            >
              <Target size={14} weight="bold" aria-hidden="true" />
              <b>{option.value}</b>
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {error ? <small id={`${id}-error`} className="field-error">{error}</small> : null}
    </div>
  );
}

function FormSection({ id, title, icon: IconComponent, className = "", headerAction, children }: { id: string; title: string; icon: Icon; className?: string; headerAction?: ReactNode; children: ReactNode }) {
  return (
    <section className={`form-section ${className}`.trim()} aria-labelledby={id}>
      <div className={`form-section-header${headerAction ? " form-section-header-with-action" : ""}`}>
        <IconComponent size={20} weight="duotone" aria-hidden="true" />
        <h3 id={id} className="form-section-title">{title}</h3>
        {headerAction ? <div className="form-section-header-action">{headerAction}</div> : null}
      </div>
      <div className="form-section-body">
        {children}
      </div>
    </section>
  );
}

const FIT_TEXT_LINE_HEIGHT = 1.3;

function FitTextArea({
  value,
  onChange,
  onBlur,
  labelledBy,
  readOnly = false,
  autoFocus = false,
  tall = false,
  baseSize = 14,
  wrapSize = 13,
  minSize = 10
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  labelledBy?: string;
  readOnly?: boolean;
  autoFocus?: boolean;
  tall?: boolean;
  baseSize?: number;
  wrapSize?: number;
  minSize?: number;
}) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [layout, setLayout] = useState({ fontSize: baseSize, lines: 1 });

  useLayoutEffect(() => {
    const box = boxRef.current;
    const input = inputRef.current;
    if (!box || !input) return;

    const measure = () => {
      const linesAt = (size: number) => {
        input.style.fontSize = `${size}px`;
        input.style.height = "auto";
        const lineHeight = size * FIT_TEXT_LINE_HEIGHT;
        return lineHeight > 0 ? Math.round(input.scrollHeight / lineHeight) : 1;
      };
      let next = { fontSize: baseSize, lines: 1 };
      if (linesAt(baseSize) > 1) {
        let size = wrapSize;
        while (size > minSize && linesAt(size) > 2) size -= 0.5;
        next = { fontSize: size, lines: Math.min(Math.max(linesAt(size), 1), 2) };
      }
      input.style.fontSize = `${next.fontSize}px`;
      input.style.height = `${Math.ceil(next.lines * next.fontSize * FIT_TEXT_LINE_HEIGHT)}px`;
      setLayout((current) => (current.fontSize === next.fontSize && current.lines === next.lines ? current : next));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [value, baseSize, wrapSize, minSize]);

  useEffect(() => {
    if (autoFocus && !readOnly) {
      const input = inputRef.current;
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    }
  }, [autoFocus, readOnly]);

  return (
    <span ref={boxRef} className={`fit-text${tall ? " fit-text-tall" : ""}${readOnly ? " fit-text-readonly" : ""}`}>
      <textarea
        ref={inputRef}
        value={value}
        rows={1}
        title={value}
        readOnly={readOnly}
        aria-labelledby={labelledBy}
        style={{ fontSize: `${layout.fontSize}px`, height: `${Math.ceil(layout.lines * layout.fontSize * FIT_TEXT_LINE_HEIGHT)}px` }}
        onChange={(event) => onChange(event.target.value.replace(/\s*\n+\s*/g, " "))}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        onBlur={onBlur}
      />
    </span>
  );
}

function SkeletonRows() {
  return <div className="skeleton-stack"><div /><div /><div /></div>;
}

function entryToForm(entry: TimeEntry | undefined, selectedDate: string, settings: Settings | null) {
  return {
    date: selectedDate,
    startTime: entry?.startTime ?? "",
    endTime: entry?.endTime ?? "",
    breakMinutes: String(entry?.breakMinutes ?? 30),
    targetMinutes: String(entry?.targetMinutes ?? settings?.dailyTargetMinutes ?? 480),
    note: entry?.note ?? ""
  };
}

export function settingsToForm(settings: Settings | null) {
  return {
    dailyTargetMinutes: minutesToHourInput(settings?.dailyTargetMinutes ?? 480),
    weeklyTargetMinutes: minutesToHourInput(settings?.weeklyTargetMinutes ?? 2400),
    flexLimitMinutes: minutesToHourInput(settings?.flexLimitMinutes ?? 6000),
    flexStartMinutes: settings?.flexStartMinutes === null || settings?.flexStartMinutes === undefined ? "" : minutesToHourInput(settings.flexStartMinutes),
    preferredWorkStartTime: settings?.preferredWorkStartTime ?? "",
    preferredWorkEndTime: settings?.preferredWorkEndTime ?? "",
    vacationEntitlementMinutes: settings?.vacationEntitlementMinutes === null || settings?.vacationEntitlementMinutes === undefined ? "" : minutesToHourInput(settings.vacationEntitlementMinutes),
    vacationUsedMinutes: minutesToHourInput(settings?.vacationUsedMinutes ?? 0),
    absenceRequestLeadDays: String(settings?.absenceRequestLeadDays ?? 14),
    absenceRequestUrgentDays: String(settings?.absenceRequestUrgentDays ?? 7)
  };
}

export function publicTransportTaxFreeYearLimitForYear(settings: Settings | null, year: number): number | null {
  const limits = settings?.publicTransportTaxFreeYearLimitsCents ?? {};
  if (Object.prototype.hasOwnProperty.call(limits, String(year))) return limits[String(year)] ?? null;
  return TRIP_RULES.transportSubsidyYearLimitCents;
}

export function publicTransportYearLimitToForm(settings: Settings | null, year: number): string {
  const limitCents = publicTransportTaxFreeYearLimitForYear(settings, year);
  return limitCents === null ? "" : centsToEuroInput(limitCents);
}

function auditPointCaseToForm(pointCase?: AuditPointCase, fallbackMonth = "") {
  return {
    name: pointCase?.name ?? "",
    taxNumber: pointCase?.taxNumber ?? "",
    firm: pointCase?.firm ?? "",
    category: pointCase?.category ?? "K0" as AuditPointCategory,
    periodStartYear: pointCase ? String(pointCase.periodStartYear) : String(currentYear()),
    periodEndYear: pointCase ? String(pointCase.periodEndYear) : String(currentYear()),
    additionalResultEuros: pointCase ? centsToEuroInput(pointCase.additionalResultCents) : "0",
    manualPoints: pointCase ? formatPointInput(pointCase.manualPointsTenths ?? 0) : "",
    manualPointsNote: pointCase?.manualPointsNote ?? "",
    section99: pointCase?.section99 ?? false,
    submissionMonth: pointCase?.submissionMonth ?? fallbackMonth,
    status: (pointCase?.status ?? "in_progress") as PointFormStatus
  };
}

function usoCaseToForm(usoCase?: UsoCase, fallbackMonth = "") {
  return {
    title: usoCase?.title ?? "",
    manualPoints: usoCase ? formatPointInput(usoCase.manualPointsTenths ?? 0) : "",
    manualPointsNote: usoCase?.manualPointsNote ?? "",
    submissionMonth: usoCase?.submissionMonth ?? fallbackMonth,
    status: (usoCase?.status ?? "in_progress") as PointFormStatus
  };
}

function otherMeasureToForm(measure?: OtherMeasure, fallbackMonth = "") {
  return {
    title: measure?.title ?? "",
    measureType: measure?.measureType ?? "",
    manualPoints: measure ? formatPointInput(measure.manualPointsTenths ?? 0) : "",
    manualPointsNote: measure?.manualPointsNote ?? "",
    submissionMonth: measure?.submissionMonth ?? fallbackMonth,
    status: (measure?.status ?? "in_progress") as PointFormStatus
  };
}

export function parsePointTenthsInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(",", ".");
  if (!/^\d+(\.\d{1})?$/.test(normalized)) return null;
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric)) return null;
  return Math.round(numeric * 10);
}

function manualPointsInputIsPositive(value: string): boolean {
  return (parsePointTenthsInput(value) ?? 0) > 0;
}

export function formatAuditTaxNumber(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 9);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 5)}/${digits.slice(5)}`;
}

function parseUsoTargetInput(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const numeric = Number(trimmed);
  if (!Number.isSafeInteger(numeric)) return null;
  return numeric;
}

export function validateAuditPointCaseForm(form: Omit<AuditPointCaseForm, "manualPoints" | "manualPointsNote"> & { manualPoints?: string; manualPointsNote?: string }):
  | { valid: true; errors: Partial<Record<keyof AuditPointCaseForm, string>>; category: AuditPointCategory; periodStartYear: number; periodEndYear: number; additionalResultCents: number; manualPointsTenths: number }
  | { valid: false; errors: Partial<Record<keyof AuditPointCaseForm, string>> } {
  const errors: Partial<Record<keyof AuditPointCaseForm, string>> = {};
  const category = form.category;
  const periodStartYear = Number(form.periodStartYear);
  const periodEndYear = Number(form.periodEndYear);
  const additionalResultCents = form.additionalResultEuros.trim() === "" ? 0 : parseEuroCentsInput(form.additionalResultEuros);
  const manualPointsInput = form.manualPoints ?? "";
  const manualPointsTenths = manualPointsInput.trim() === "" ? 0 : parsePointTenthsInput(manualPointsInput);

  if (!form.name.trim()) errors.name = "Bitte einen Namen eingeben.";
  if (!isAuditPointCategory(category)) errors.category = "Bitte eine gültige Betriebskategorie wählen.";
  if (!Number.isInteger(periodStartYear) || periodStartYear < 1900 || periodStartYear > 2200) errors.periodStartYear = "Bitte ein gültiges Jahr eingeben.";
  if (!Number.isInteger(periodEndYear) || periodEndYear < 1900 || periodEndYear > 2200) errors.periodEndYear = "Bitte ein gültiges Jahr eingeben.";
  if (Number.isInteger(periodStartYear) && Number.isInteger(periodEndYear) && periodEndYear < periodStartYear) errors.periodEndYear = "Bis-Jahr darf nicht vor Von-Jahr liegen.";
  if (additionalResultCents === null) errors.additionalResultEuros = "Bitte einen Betrag mit maximal zwei Dezimalstellen eingeben.";
  if (manualPointsTenths === null) errors.manualPoints = "Bitte Zusatzpunkte mit maximal einer Nachkommastelle eingeben.";
  if (form.submissionMonth !== "" && !isValidAuditPointMonth(form.submissionMonth)) errors.submissionMonth = "Bitte einen gültigen Abgabemonat wählen.";

  if (Object.keys(errors).length > 0 || !isAuditPointCategory(category) || additionalResultCents === null || manualPointsTenths === null) {
    return { valid: false, errors };
  }

  return { valid: true, errors, category, periodStartYear, periodEndYear, additionalResultCents, manualPointsTenths };
}

export function validateUsoCaseForm(form: Omit<ReturnType<typeof usoCaseToForm>, "manualPoints" | "manualPointsNote"> & { manualPoints?: string; manualPointsNote?: string }):
  | { valid: true; errors: Partial<Record<keyof ReturnType<typeof usoCaseToForm>, string>>; manualPointsTenths: number }
  | { valid: false; errors: Partial<Record<keyof ReturnType<typeof usoCaseToForm>, string>> } {
  const errors: Partial<Record<keyof ReturnType<typeof usoCaseToForm>, string>> = {};
  const manualPointsInput = form.manualPoints ?? "";
  const manualPointsTenths = manualPointsInput.trim() === "" ? 0 : parsePointTenthsInput(manualPointsInput);
  if (!form.title.trim()) errors.title = "Bitte einen Titel eingeben.";
  if (manualPointsTenths === null) errors.manualPoints = "Bitte Zusatzpunkte mit maximal einer Nachkommastelle eingeben.";
  if (form.submissionMonth !== "" && !isValidAuditPointMonth(form.submissionMonth)) errors.submissionMonth = "Bitte einen gültigen Abgabemonat wählen.";
  if (Object.keys(errors).length > 0 || manualPointsTenths === null) return { valid: false, errors };
  return { valid: true, errors, manualPointsTenths };
}

export function validateOtherMeasureForm(form: Omit<ReturnType<typeof otherMeasureToForm>, "manualPoints" | "manualPointsNote"> & { manualPoints?: string; manualPointsNote?: string }):
  | { valid: true; errors: Partial<Record<keyof ReturnType<typeof otherMeasureToForm>, string>>; manualPointsTenths: number }
  | { valid: false; errors: Partial<Record<keyof ReturnType<typeof otherMeasureToForm>, string>> } {
  const errors: Partial<Record<keyof ReturnType<typeof otherMeasureToForm>, string>> = {};
  const manualPointsInput = form.manualPoints ?? "";
  const manualPointsTenths = manualPointsInput.trim() === "" ? 0 : parsePointTenthsInput(manualPointsInput);
  if (!form.title.trim()) errors.title = "Bitte einen Titel eingeben.";
  if (!form.measureType.trim()) errors.measureType = "Bitte eine Art eingeben.";
  if (manualPointsTenths === null) errors.manualPoints = "Bitte Zusatzpunkte mit maximal einer Nachkommastelle eingeben.";
  if (form.submissionMonth !== "" && !isValidAuditPointMonth(form.submissionMonth)) errors.submissionMonth = "Bitte einen gültigen Abgabemonat wählen.";
  if (Object.keys(errors).length > 0 || manualPointsTenths === null) return { valid: false, errors };
  return { valid: true, errors, manualPointsTenths };
}

function auditPointCaseDraftForPreview(form: AuditPointCaseForm): Pick<AuditPointCase, "category" | "periodStartYear" | "periodEndYear" | "additionalResultCents" | "section99" | "manualPointsTenths"> | null {
  const validation = validateAuditPointCaseForm({ ...form, name: form.name || "x" });
  if (!validation.valid) return null;
  return {
    category: validation.category,
    periodStartYear: validation.periodStartYear,
    periodEndYear: validation.periodEndYear,
    additionalResultCents: validation.additionalResultCents,
    section99: form.section99,
    manualPointsTenths: validation.manualPointsTenths
  };
}

function isValidAuditPointMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function auditPointMonthOptions(cases: Pick<AuditPointCase, "submissionMonth">[], selectedMonth: string): string[] {
  return [...new Set([selectedMonth, todayKey().slice(0, 7), ...cases.map((pointCase) => pointCase.submissionMonth)].filter(isValidAuditPointMonth))].sort((a, b) => b.localeCompare(a));
}

function formatPointTenths(tenths: number): string {
  return (tenths / 10).toLocaleString("de-AT", { minimumFractionDigits: tenths % 10 === 0 ? 0 : 1, maximumFractionDigits: 1 });
}

function formatPointInput(tenths: number): string {
  return (tenths / 10).toLocaleString("de-AT", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}

export function tripToForm(trip?: Trip) {
  return {
    date: trip?.date ?? todayKey(),
    startTime: trip?.startTime ?? "",
    endTime: trip?.endTime ?? "",
    reason: trip?.reason ?? "",
    origin: trip?.origin ?? DEFAULT_TRIP_ORIGIN,
    destination: trip?.destination ?? "",
    municipalityCode: trip?.municipalityCode ?? "",
    transportType: trip?.transportType ?? "kilometergeld" as TripTransportType,
    oneWayKilometers: trip ? String(trip.oneWayKilometers) : "",
    otherCostsEuros: trip ? centsToEuroInput(trip.otherCostsCents) : "0",
    otherCostsDescription: trip?.otherCostsDescription ?? "",
    employerDoesNotReimburseCosts: trip?.employerReimbursedCosts === false,
    ticketPriceEuros: trip ? centsToEuroInput(trip.ticketPriceCents ?? 0) : "0",
    publicTransportTicketQueryDate: trip?.transportType === "oeffi-zuschuss" ? trip.publicTransportTicketQueryDate ?? "" : "",
    note: trip?.note ?? "",
    done: trip?.done ?? false
  };
}

function tripPaymentToForm() {
  return {
    date: todayKey(),
    amountEuros: "",
    note: ""
  };
}

export function stripTripMeta(trip: Trip): Omit<Trip, "id" | "createdAt" | "updatedAt"> {
  return {
    date: trip.date,
    startTime: trip.startTime,
    endTime: trip.endTime,
    durationMinutes: trip.durationMinutes,
    reason: trip.reason,
    origin: trip.origin,
    destination: trip.destination,
    municipalityCode: trip.municipalityCode,
    transportType: trip.transportType,
    oneWayKilometers: trip.oneWayKilometers,
    perDiemCents: trip.perDiemCents,
    otherCostsCents: trip.otherCostsCents,
    otherCostsDescription: trip.otherCostsDescription ?? "",
    employerReimbursedCosts: trip.employerReimbursedCosts ?? true,
    ticketPriceCents: trip.ticketPriceCents ?? 0,
    publicTransportTicketQueryDate: trip.transportType === "oeffi-zuschuss" ? trip.publicTransportTicketQueryDate?.trim() || undefined : undefined,
    taxableTransportSubsidyCents: trip.taxableTransportSubsidyCents ?? 0,
    transportSubsidyTaxCents: 0,
    note: trip.note ?? "",
    done: trip.done
  };
}

export function duplicatedTripDraft(trip: Trip, date = todayKey()): Omit<Trip, "id" | "createdAt" | "updatedAt"> {
  return {
    ...stripTripMeta(trip),
    date,
    startTime: undefined,
    endTime: undefined,
    durationMinutes: 0,
    perDiemCents: 0,
    done: false
  };
}

export function validateSettingsForm(form: SettingsForm): SettingsErrors {
  const errors: SettingsErrors = {};
  const fields: Array<[keyof SettingsForm, string | undefined]> = [
    ["dailyTargetMinutes", validateHourField(form.dailyTargetMinutes, 1, 900)],
    ["weeklyTargetMinutes", validateHourField(form.weeklyTargetMinutes, 1, 4000)],
    ["flexLimitMinutes", validateHourField(form.flexLimitMinutes, 0, 20000)],
    ["flexStartMinutes", validateHourField(form.flexStartMinutes, -20000, 20000, true)],
    ["preferredWorkStartTime", validateOptionalTimeField(form.preferredWorkStartTime)],
    ["preferredWorkEndTime", validateOptionalTimeField(form.preferredWorkEndTime)],
    ["vacationEntitlementMinutes", validateHourField(form.vacationEntitlementMinutes, 0, 20000, true)],
    ["vacationUsedMinutes", validateHourField(form.vacationUsedMinutes, 0, 20000)],
    ["absenceRequestLeadDays", parseIntegerInRange(form.absenceRequestLeadDays, 1, 90) === null ? "Bitte 1 bis 90 Tage eingeben." : undefined],
    ["absenceRequestUrgentDays", parseIntegerInRange(form.absenceRequestUrgentDays, 0, 60) === null ? "Bitte 0 bis 60 Tage eingeben." : undefined]
  ];

  for (const [field, error] of fields) {
    if (error) errors[field] = error;
  }

  return errors;
}

function validateOptionalTimeField(value: string): string | undefined {
  return normalizeTimeInput(value) === null ? "Bitte als HH:MM eingeben, z.B. 07:30." : undefined;
}

function validateEuroField(value: string, optional = false): string | undefined {
  if (optional && value.trim() === "") return undefined;
  const cents = parseEuroCentsInput(value);
  if (cents === null || cents < 0) return "Bitte einen EUR-Betrag mit maximal zwei Dezimalstellen eingeben.";
  return undefined;
}

function validateHourField(value: string, minMinutes: number, maxMinutes: number, optional = false): string | undefined {
  const trimmed = value.trim();
  if (optional && trimmed === "") return undefined;
  const minutes = parseHoursToMinutes(value);
  if (minutes === null || minutes < minMinutes || minutes > maxMinutes) {
    return `Bitte ${minutesToHourInput(minMinutes)} bis ${minutesToHourInput(maxMinutes)} Stunden eingeben.`;
  }
  return undefined;
}

function clampNumber(value: string, min: number, max: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return min;
  return Math.min(Math.max(Math.round(numeric), min), max);
}

function parseIntegerInRange(value: string, min: number, max: number): number | null {
  const numeric = Number(value);
  if (!Number.isInteger(numeric) || numeric < min || numeric > max) return null;
  return numeric;
}

function hoursToMinutes(value: string): number {
  return parseHoursToMinutes(value) ?? 0;
}

function clampHoursToMinutes(value: string, minMinutes: number, maxMinutes: number): number {
  return Math.min(Math.max(hoursToMinutes(value), minMinutes), maxMinutes);
}

function parseDecimalNumber(value: string): number {
  const numeric = Number(value.trim().replace(",", "."));
  return Number.isFinite(numeric) ? Math.max(numeric, 0) : 0;
}

export function parseEuroCentsInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/\s/g, "");
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");
  const decimalSeparator = lastComma > lastDot ? "," : ".";
  const hasDecimalSeparator = lastComma !== -1 || lastDot !== -1;
  const normalized = hasDecimalSeparator
    ? compact
      .replace(new RegExp(`\\${decimalSeparator === "," ? "." : ","}`, "g"), "")
      .replace(decimalSeparator, ".")
    : compact;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric)) return null;
  return Math.round(numeric * 100);
}

function eurosToCents(value: string): number {
  return Math.round(parseDecimalNumber(value) * 100);
}

function centsToEuroInput(cents: number): string {
  return (cents / 100).toLocaleString("de-AT", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatEuroCents(cents: number): string {
  return `${(cents / 100).toLocaleString("de-AT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EUR`;
}

function formatEuroAmount(cents: number): string {
  return (cents / 100).toLocaleString("de-AT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatKilometers(kilometers: number): string {
  return `${kilometers.toLocaleString("de-AT", { maximumFractionDigits: 1 })} km`;
}

function formatEuroSymbolCents(cents: number): string {
  return `${(cents / 100).toLocaleString("de-AT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

export function formatDateOnly(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return "-";
  const [year, month, day] = dateKey.split("-");
  return `${day}.${month}.${year}`;
}

export function setupMissingItems(settings: Pick<Settings, "flexStartMinutes" | "vacationEntitlementMinutes"> | null): string[] {
  if (!settings) return [];
  return [settings.flexStartMinutes === null ? "Gleitzeitstartwert" : null, settings.vacationEntitlementMinutes === null ? "Urlaubsanspruch" : null].filter((item): item is string => item !== null);
}

function formatLongDateKey(dateKey: string): string {
  return `${weekdayName(dateKey)}, ${formatDateOnly(dateKey)}`;
}

export function preferredTimeEntryDate(entries: Pick<TimeEntry, "date" | "startTime" | "endTime">[], currentDate = todayKey()): string {
  const openEntry = entries
    .filter((entry) => isOverdueWeekdayMissingEnd(entry, currentDate))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return openEntry?.date ?? currentDate;
}

function isOverdueWeekdayMissingEnd(entry: Pick<TimeEntry, "date" | "startTime" | "endTime"> | undefined, currentDate = todayKey()): boolean {
  if (!entry?.startTime || entry.endTime || !isValidDateKey(entry.date) || entry.date >= currentDate) return false;
  const weekday = parseDateKey(entry.date).getDay();
  return weekday >= 1 && weekday <= 5;
}

function isTripIncomplete(trip: Pick<Trip, "startTime" | "endTime">): boolean {
  return !trip.startTime || !trip.endTime;
}

function formatTripOrigin(origin: string): string {
  return origin === DEFAULT_TRIP_ORIGIN ? "" : origin || "";
}

export function formatTripCopyDateTime(trip: Pick<Trip, "date" | "startTime" | "endTime">, field: "startTime" | "endTime"): string {
  const time = trip[field];
  const [year, month, day] = trip.date.split("-");
  return time && year && month && day ? `${day}.${month}.${year}, ${time}` : "";
}

export function sortedOpenTrips(trips: Trip[]): Trip[] {
  return trips
    .filter((trip) => !trip.done)
    .sort((a, b) => (
      a.date.localeCompare(b.date)
      || (a.startTime ?? "").localeCompare(b.startTime ?? "")
      || a.createdAt.localeCompare(b.createdAt)
      || a.id.localeCompare(b.id)
    ));
}

export function openTripFields(trip: Trip, municipalities: Municipality[] = []): OpenTripField[] {
  const isPublicTransport = trip.transportType === "oeffi-zuschuss";
  const isKilometerAllowance = trip.transportType === "kilometergeld";
  const destination = trip.destination.trim();
  const publicTransportDestination = publicTransportDestinationPlace(destination, municipalities);
  const ticketPriceCents = trip.ticketPriceCents ?? 0;
  const ticketQueryDate = trip.publicTransportTicketQueryDate ?? "";
  const municipalityCode = trip.municipalityCode?.trim() || findMunicipalityForAddress(destination, municipalities)?.code || "";
  const fields: OpenTripField[] = [
    { group: "travel", label: "Zeit von", value: formatTripCopyDateTime(trip, "startTime"), ready: Boolean(trip.startTime), layout: "short" },
    { group: "travel", label: "Zeit bis", value: formatTripCopyDateTime(trip, "endTime"), ready: Boolean(trip.endTime), layout: "short" },
    { group: "travel", label: "Grund", value: trip.reason, ready: Boolean(trip.reason.trim()), layout: "short" },
    { group: "route", label: "Gemeindekennzahl", value: municipalityCode, ready: Boolean(municipalityCode), layout: "short" }
  ];
  if (destination) {
    fields.push({ group: "route", label: "Zieladresse", value: destination, ready: true, layout: "wide" });
  }
  if (isPublicTransport) {
    fields.push(
      { group: "costs", label: "Ticketpreis je Richtung", value: centsToEuroInput(ticketPriceCents), ready: ticketPriceCents > 0, layout: "short", unit: "EUR" },
      {
        group: "costs",
        label: "Ticketnachweis",
        value: `Abfrage im ÖBB Scotty, ÖBB-Ticket, 2. Klasse, ohne Vergünstigungen, Eisenstadt - ${publicTransportDestination}, je Strecke ${formatEuroSymbolCents(ticketPriceCents)} (=> ${formatEuroSymbolCents(ticketPriceCents * 2)}), Abfrage am ${formatDateOnly(ticketQueryDate)}, für die Dienstreise vom ${formatDateOnly(trip.date)})`,
        ready: ticketPriceCents > 0 && Boolean(ticketQueryDate) && Boolean(publicTransportDestination),
        layout: "wide",
        unit: ""
      },
      { group: "costs", label: "Beschreibung", value: "Fahrt Öffis", ready: true, layout: "short" },
      { group: "costs", label: "Anzahl", value: trip.oneWayKilometers.toLocaleString("de-AT", { maximumFractionDigits: 1 }), ready: trip.oneWayKilometers > 0, layout: "short", unit: "km" },
      { group: "remarks", label: "Bemerkungen", value: `Fahrt wurde mit öffentlichen Verkehrsmitteln angetreten. Eisenstadt Finanzamt -> ${destination}\n\nKilometer laut Google Maps`, ready: Boolean(destination), layout: "wide" }
    );
  }
  if (isKilometerAllowance) {
    fields.push(
      { group: "costs", label: "Beschreibung", value: "Kilometergeld", ready: true, layout: "short" },
      { group: "costs", label: "Anzahl", value: (trip.oneWayKilometers * 2).toLocaleString("de-AT", { maximumFractionDigits: 1 }), ready: trip.oneWayKilometers > 0, layout: "short", unit: "km" },
      { group: "remarks", label: "Bemerkungen", value: `Alle Dienstautos waren belegt (siehe Screenshot), daher wurde das amtliche Kilometergeld verrechnet. ${formatTripOrigin(trip.origin) || DEFAULT_TRIP_ORIGIN} -> ${destination}\n\nKilometer laut Google Maps`, ready: Boolean(destination), layout: "wide" }
    );
  }
  return fields;
}

export function publicTransportDestinationPlace(destination: string, municipalities: Municipality[]): string {
  const municipality = findMunicipalityForAddress(destination, municipalities);
  if (municipality?.localityName?.trim()) return municipality.localityName.trim();
  if (municipality?.name.trim()) return municipality.name.trim();
  return municipalityQueryFromAddress(destination).trim();
}

function deltaTone(minutes: number): "plus" | "minus" | "zero" {
  if (minutes > 0) return "plus";
  if (minutes < 0) return "minus";
  return "zero";
}

function buildGoogleMapsUrl(origin: string, destination: string): string | null {
  const trimmedOrigin = origin.trim();
  const trimmedDestination = destination.trim();
  if (!trimmedOrigin || !trimmedDestination) return null;
  const params = new URLSearchParams({
    api: "1",
    origin: trimmedOrigin,
    destination: trimmedDestination
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Datei konnte nicht gelesen werden."));
    });
    reader.addEventListener("error", () => reject(new Error("Datei konnte nicht gelesen werden.")));
    reader.readAsDataURL(file);
  });
}

function evidenceTypeForZone(zone: TripEvidenceZone): TripFileType {
  if (zone === "google-maps") return "google-maps-nachweis";
  if (zone === "ticket-price") return "oebb-verbindungskosten";
  return "sonstiger-beleg";
}

function evidenceDescriptionForZone(zone: TripEvidenceZone): string {
  if (zone === "google-maps") return "Screenshot der Route in Google Maps.";
  if (zone === "ticket-price") return "Screenshot des Ticketpreises.";
  return "Beleg oder Screenshot zur Reise.";
}

function tripFileTypeLabel(type: TripFileType): string {
  if (type === "google-maps-nachweis") return "Google Maps";
  if (type === "dienstauto-nachweis") return "Dienstauto-Nachweis";
  if (type === "oebb-verbindungskosten") return "Ticketpreis";
  return "Sonstiger Beleg";
}

function evidenceZoneForFile(file: TripFile): TripEvidenceZone {
  if (file.type === "google-maps-nachweis") return "google-maps";
  if (file.type === "oebb-verbindungskosten") return "ticket-price";
  return "other";
}

function imageExtension(fileName: string, mimeType: string): string {
  const match = fileName.match(/\.(png|jpe?g|webp|gif|bmp|avif)$/i);
  if (match) return `.${match[1].toLowerCase()}`;
  const mimeExtensions: Record<string, string> = {
    "image/avif": ".avif",
    "image/bmp": ".bmp",
    "image/gif": ".gif",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp"
  };
  return mimeExtensions[mimeType.toLowerCase()] ?? ".png";
}

export function tripEvidenceFileName(file: TripFile, tripDate: string, tripFiles: TripFile[]): string {
  const zone = evidenceZoneForFile(file);
  if (zone === "other" || !isValidDateKey(tripDate)) return file.fileName;
  const prefix = zone === "google-maps" ? "google_maps" : "ticketpreis";
  const date = `${tripDate.slice(8, 10)}.${tripDate.slice(5, 7)}.${tripDate.slice(2, 4)}`;
  const orderedFiles = tripFiles
    .filter((candidate) => evidenceZoneForFile(candidate) === zone)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
  const position = Math.max(orderedFiles.findIndex((candidate) => candidate.id === file.id) + 1, 1);
  const suffix = position > 1 ? `_${position}` : "";
  return `${prefix}_${date}${suffix}${imageExtension(file.fileName, file.mimeType)}`;
}

function formatFileSize(bytes: number): string {
  return formatBytes(bytes);
}

function formatStorageEstimate(estimate: StorageEstimate | null): string {
  if (!estimate?.usage) return "lokal";
  const usage = formatBytes(estimate.usage);
  return estimate.quota ? `${usage} von ${formatBytes(estimate.quota)}` : usage;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toLocaleString("de-AT", { maximumFractionDigits: unitIndex === 0 ? 0 : 1 })} ${units[unitIndex]}`;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1);
}

export function normalizeTimeInput(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return "";

  const hourMatch = /^(\d{1,2})$/.exec(trimmed);
  const colonMatch = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  const compactMatch = /^(\d{3,4})$/.exec(trimmed);
  if (!hourMatch && !colonMatch && !compactMatch) return null;

  let hours = hourMatch ? Number(hourMatch[1]) : colonMatch ? Number(colonMatch[1]) : Number(trimmed.slice(0, -2));
  let minutes = hourMatch ? 0 : colonMatch ? Number(colonMatch[2]) : Number(trimmed.slice(-2));

  if (compactMatch && trimmed.length === 3 && minutes > 59) {
    hours = Number(trimmed.slice(0, 2));
    minutes = Number(trimmed.slice(2)) * 10;
  }

  if (hours > 23 || minutes > 59) return null;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function previewTime(value: string): string | undefined {
  const normalized = normalizeTimeInput(value);
  return normalized === null || normalized === "" ? undefined : normalized;
}

function timeForSave(value: string, fallback?: string): string | undefined {
  const normalized = normalizeTimeInput(value);
  if (normalized === null) return fallback;
  return normalized || undefined;
}
