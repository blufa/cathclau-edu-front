import { api } from "./client";

// ── 10.1 Académique ────────────────────────────────────────────────────────
export interface ClassAcademicRow {
  classId: number;
  className: string;
  studentCount: number;
  classAverage: string;
  highestAverage: string;
  lowestAverage: string;
  passRate: string;
}
export interface TopStudentRow {
  studentId: number;
  studentName: string;
  classId: number;
  className: string;
  overallAverage: string;
  rank: number | null;
}
export interface AcademicDashboard {
  periodId: number;
  studentCount: number;
  overallAverage: string;
  passRate: string;
  classes: ClassAcademicRow[];
  topStudents: TopStudentRow[];
}

export function getAcademicDashboard(periodId: number, top = 10): Promise<AcademicDashboard> {
  return api.get<AcademicDashboard>("/dashboard/academic", { query: { periodId, top } });
}

// ── Présences élèves du jour ──────────────────────────────────────────────
export interface TodayAttendanceStats {
  expectedCount: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  presentPercentage: string;
}

/** Taux de présence élèves du jour, toutes classes confondues. Le pourcentage se stabilise en
 * cours de journée (un job planifié marque automatiquement absents les élèves non pointés à 14h). */
export function getTodayAttendanceStats(): Promise<TodayAttendanceStats> {
  return api.get<TodayAttendanceStats>("/dashboard/attendance/today");
}

/** Un jour de l'historique de présence école entière — toujours une entrée par jour de la plage,
 * même 0/0/0 sans aucun enregistrement ce jour-là (pas de trou dans le graphique). */
export interface DailyAttendanceStats {
  date: string;
  presentCount: number;
  absentCount: number;
  lateCount: number;
}
/** Historique présences/absences/retards école entière des `days` derniers jours (tableau de bord
 * principal). */
export function getAttendanceHistory(days = 14): Promise<DailyAttendanceStats[]> {
  return api.get<DailyAttendanceStats[]>("/dashboard/attendance/history", { query: { days } });
}

// ── 10.2 Financier ─────────────────────────────────────────────────────────
export interface FinanceDashboard {
  invoiced: string;
  collected: string;
  outstanding: string;
  recoveryRate: string;
  unpaidInvoices: number;
}

export function getFinanceDashboard(): Promise<FinanceDashboard> {
  return api.get<FinanceDashboard>("/dashboard/finance");
}

/** Argent RÉELLEMENT en caisse, cumulé depuis toujours : encaissé réel (déjà net des retenues
 * avantage personnel) moins dépenses moins paie réellement sortie (salaires payés + avances). */
export interface CashBalance {
  collected: string;
  expenses: string;
  paidPayroll: string;
  balance: string;
}

export function getCashBalance(): Promise<CashBalance> {
  return api.get<CashBalance>("/dashboard/finance/cash-balance");
}

export interface UpcomingInstallment {
  installmentId: number;
  feeId: number;
  label: string;
  dueDate: string;
  amount: string;
}

/** Prochaines échéances de paiement des frais (statut en attente), triées par date limite croissante. */
export function getUpcomingInstallments(daysAhead = 30, limit = 5): Promise<UpcomingInstallment[]> {
  return api.get<UpcomingInstallment[]>("/dashboard/finance/upcoming-installments", { query: { daysAhead, limit } });
}

export interface ProjectionMonth {
  year: number;
  month: number;
  expectedInflow: string;
  expectedOutflow: string;
  net: string;
  cumulativeNet: string;
}
export interface CashflowProjection {
  outstandingReceivables: string;
  avgMonthlyCollection: string;
  recurringPayroll: string;
  /** Tendance des encaissements mensuels (régression linéaire simple, §6) : HAUSSE, BAISSE ou STABLE. */
  collectionTrend: "HAUSSE" | "BAISSE" | "STABLE";
  months: ProjectionMonth[];
}

export function getCashflowProjection(months = 6): Promise<CashflowProjection> {
  return api.get<CashflowProjection>("/dashboard/finance/projection", { query: { months } });
}

// ── 10.3 RH ────────────────────────────────────────────────────────────────
export interface TeacherHrRow {
  teacherId: number;
  teacherName: string;
  presentDays: number;
  absentDays: number;
  effectiveHours: number;
  attendanceRate: string;
}
export interface HrDashboard {
  year: number;
  month: number;
  teacherCount: number;
  totalPresentDays: number;
  totalAbsentDays: number;
  totalEffectiveHours: number;
  teachers: TeacherHrRow[];
}

export function getHrDashboard(year: number, month: number): Promise<HrDashboard> {
  return api.get<HrDashboard>("/dashboard/hr", { query: { year, month } });
}

export interface TeacherPerformanceRow {
  teacherId: number;
  teacherName: string;
  performanceScore: string;
  completionRate: string;
  attendanceRate: string;
  punctualityRate: string;
  effectiveHours: number;
  lateMinutes: number;
}
export interface PerformanceDashboard {
  year: number;
  month: number;
  teacherCount: number;
  teachers: TeacherPerformanceRow[];
}

export function getTeacherPerformance(year: number, month: number): Promise<PerformanceDashboard> {
  return api.get<PerformanceDashboard>("/dashboard/hr/performance", { query: { year, month } });
}

// ── Vision Fondateur ───────────────────────────────────────────────────────
export interface ClassRecoveryRow {
  classId: number;
  className: string;
  invoiced: string;
  collected: string;
  outstanding: string;
  recoveryRate: string;
}
export interface PeriodRecoveryRow {
  periodLabel: string;
  invoiced: string;
  collected: string;
  outstanding: string;
  recoveryRate: string;
}
export interface TopDebtorRow {
  studentId: number;
  studentName: string;
  classId: number | null;
  className: string | null;
  outstanding: string;
}
// Forme brute de gn.lacaeducation.billing.BillingStats renvoyée telle quelle par /dashboard/founder
// (contrairement à /dashboard/finance, qui la remappe explicitement dans FinanceDashboard) — même 4
// premiers champs, mais la clé JSON du compteur est `unpaidCount`, pas `unpaidInvoices`.
export interface BillingStatsView {
  invoiced: string;
  collected: string;
  outstanding: string;
  recoveryRate: string;
  unpaidCount: number;
  paidCount: number;
}

export interface RecoveryView {
  overall: BillingStatsView;
  byClass: ClassRecoveryRow[];
  byPeriod: PeriodRecoveryRow[];
  topDebtors: TopDebtorRow[];
}
export interface PayrollMassSummary {
  totalHourlyRateNormal: string;
  totalHourlyRateExam: string;
  teacherMonthlyPayroll: string;
  staffMonthlyPayroll: string;
  totalMonthlyPayroll: string;
  teacherCount: number;
  staffCount: number;
}
/**
 * Masse salariale RÉELLE : contrairement à PayrollMassSummary (part enseignants projetée depuis
 * l'emploi du temps), celle-ci se base sur les heures réellement réalisées (cahier de textes,
 * retards/départs anticipés déjà déduits) — avec le cumul des retards/départs anticipés de tous
 * les enseignants, pour repérer l'écart entre le théorique et le réel.
 */
export interface RealPayrollSummary {
  teacherMonthlyPayroll: string;
  staffMonthlyPayroll: string;
  totalMonthlyPayroll: string;
  totalLateMinutes: number;
  totalEarlyMinutes: number;
  totalRealizedMinutes: number;
}
/** Heures réalisées (cahier de textes) vs heures dues (emploi du temps) ce mois-ci, par enseignant. */
export interface TeacherHoursProgress {
  teacherId: number;
  teacherName: string;
  dueMinutes: number;
  realizedMinutes: number;
}

/** Une avance sur salaire accordée ce mois — className null si personnel non-enseignant ou si
 * l'enseignant n'a aucune classe résolue (juste pour affichage, pas une vérité exhaustive). */
export interface SalaryAdvanceDetail {
  employeeName: string;
  className: string | null;
  grantedAt: string;
  amount: string;
}
/** État financier du mois (tableau de bord principal) : masse salariale enseignants Maternelle/
 * Primaire/Secondaire + personnel + avances sur salaire accordées ce mois (montant réellement sorti). */
export interface MonthlyFinancialSummary {
  maternelleTeacherPayroll: string;
  primaryTeacherPayroll: string;
  secondaryTeacherPayroll: string;
  staffPayroll: string;
  salaryAdvancesTotal: string;
  total: string;
  /** Cumul réel des salaires marqués payés ce mois (pas une masse théorique) — s'additionne à
   * chaque "Marquer payée" sur une fiche de paie. */
  actualPaidSalariesTotal: string;
  /** Encaissé RÉEL (paiements réussis) du MÊME mois demandé — §retour comptable, "surplus"
   * inexpliqué sur le tableau de bord : "Encaissé net" comparait jusqu'ici ce cumul de salaires d'UN
   * SEUL mois à un encaissé CUMULÉ depuis le début de l'année scolaire (deux périodes différentes).
   * Toujours utiliser ce champ-ci (jamais le total des factures toutes périodes confondues) pour
   * calculer "Encaissé net (après paie)". */
  collectedTotal: string;
  advances: SalaryAdvanceDetail[];
}
export function getMonthlyFinancialSummary(year?: number, month?: number): Promise<MonthlyFinancialSummary> {
  return api.get<MonthlyFinancialSummary>("/dashboard/finance/payroll-summary", { query: { year, month } });
}
/** Estimation du salaire dû pour un mois donné, dans la projection sur l'année scolaire. */
export interface MonthProjection {
  year: number;
  month: number;
  teacherPayroll: string;
  staffPayroll: string;
  total: string;
}
/** Projection mois par mois (9 mois par défaut) de la masse salariale, jours ouvrés/fériés pris en compte. */
export interface SchoolYearProjection {
  months: MonthProjection[];
  totalTeachers: string;
  totalStaff: string;
  grandTotal: string;
}
export interface SubsidyStats {
  activeExemptionsCount: number;
  totalExemptions: number;
  partialExemptions: number;
  /** Montant réellement déduit via une exonération/avantage personnel (accordé par le comptable à
   * l'inscription) — plus la détection automatique par fratrie, retirée du calcul. */
  exemptionDiscountAmount: string;
  exemptionDiscountInvoiceCount: number;
  exemptionDiscountInvoicePaidCount: number;
  studentsFullySettledMonthlyFees: number;
  /** Montant réellement déduit via la remise "paiement anticipé" — remise réelle, pas une estimation. */
  earlyPaymentDiscountApplied: string;
  /** ESTIMATION de la valeur des exonérations TOTALES (100%) actives sur la mensualité — une
   * exonération 100% ne produit jamais de facture (évite qu'une facture à 0 GNF soit cochée par
   * erreur avec le reste), donc ce montant n'existe nulle part en base : recalculé à la volée à
   * partir des échéances configurées pour la classe de chaque élève concerné, moins précis qu'un
   * vrai montant facturé (ex. ne reflète pas une exonération accordée/révoquée en cours d'année). */
  totalExemptionEstimatedValue: string;
}
export interface FounderAlert {
  level: "INFO" | "WARNING" | "CRITICAL";
  code: string;
  message: string;
}
export interface FounderYearComparison {
  compareAcademicYearId: number;
  invoicedDelta: string;
  collectedDelta: string;
  recoveryRateDelta: string;
}
/** Salaire d'un enseignant précis : son mois affiché + son estimation cumulée jusqu'à la fin de l'année. */
export interface TeacherSalary {
  teacherId: number;
  teacherName: string;
  monthlyPay: string;
  annualProjection: string;
}
export interface FounderDashboard {
  academicYearId: number;
  recovery: RecoveryView;
  payroll: PayrollMassSummary;
  realPayroll: RealPayrollSummary;
  teacherHours: TeacherHoursProgress[];
  payrollProjection: SchoolYearProjection;
  teacherSalaries: TeacherSalary[];
  subsidy: SubsidyStats;
  alerts: FounderAlert[];
  comparison: FounderYearComparison | null;
}

export function getFounderDashboard(
  academicYearId: number,
  /** monthsCount : impose la longueur de la projection de masse salariale (§payroll) — sinon dérivée
   * de la durée réelle restante de l'année scolaire jusqu'à sa date de fin. */
  options?: { year?: number; month?: number; compareAcademicYearId?: number; topDebtors?: number; monthsCount?: number },
): Promise<FounderDashboard> {
  return api.get<FounderDashboard>("/dashboard/founder", {
    query: { academicYearId, ...options },
  });
}

/** Élève parti en cours d'année (abandon) sur une année scolaire, avec le montant de factures
 * autrefois impayées désormais annulées (jamais ce qui a déjà été encaissé) — pour que le comptable
 * puisse justifier la disparition de ces montants des statistiques de recouvrement. */
export interface AbandonedStudentRow {
  studentId: number;
  studentName: string;
  classId: number | null;
  className: string | null;
  writtenOffAmount: string;
}

export function getAbandonedStudents(academicYearId: number): Promise<AbandonedStudentRow[]> {
  return api.get<AbandonedStudentRow[]>("/dashboard/founder/abandoned-students", { query: { academicYearId } });
}

/** Journal d'un jour précis (§retour comptable : "ce jour tu inscris tant d'élèves en classe, voici
 * les factures encaissées, voici l'argent collecté") — élèves inscrits (avec classe), factures
 * encaissées (détail + total), et élèves transférés de classe ce jour-là. Les transferts ne
 * remontent que depuis le correctif qui les journalise (AuditEventListener côté backend) — un
 * transfert antérieur n'apparaît jamais ici, aucune date fiable n'existait avant. */
export interface JournalEnrollmentLine {
  studentId: number;
  studentName: string;
  studentNumber: string | null;
  className: string | null;
  type: string | null;
  status: string;
}
export interface JournalPaymentLine {
  paymentId: number;
  studentId: number;
  studentName: string;
  amount: string;
  channel: string | null;
  reference: string | null;
}
export interface JournalTransferLine {
  studentId: number;
  studentName: string;
  oldClassName: string | null;
  newClassName: string | null;
}
export interface DailyJournal {
  date: string;
  enrollments: JournalEnrollmentLine[];
  payments: JournalPaymentLine[];
  totalCollected: string;
  transfers: JournalTransferLine[];
}
export function getDailyJournal(date?: string): Promise<DailyJournal> {
  return api.get<DailyJournal>("/dashboard/journal-jour", { query: { date } });
}
