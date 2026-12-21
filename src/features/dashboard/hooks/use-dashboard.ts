import { useQuery } from "@tanstack/react-query";
import { qk } from "@/lib/query";
import { searchStudents } from "@/lib/api/students";
import { getEnrollmentReceipts, listInvoicesByTenant } from "@/lib/api/billing";
import {
  getAttendanceHistory,
  getCashBalance,
  getFinanceDashboard,
  getMonthlyFinancialSummary,
  type CashBalance,
  type DailyAttendanceStats,
  type FinanceDashboard,
  type MonthlyFinancialSummary,
} from "@/lib/api/reporting";
import { listCommunicationsByTenant } from "@/lib/api/communication";
import type { Invoice } from "@/lib/types/billing";
import type { Communication } from "@/lib/types/communication";

/** Effectif élèves courant (utilisé pour la carte quota du dashboard). */
export function useStudentsCountQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.students.list({ size: 1 }),
    queryFn: () => searchStudents({ size: 1 }),
    enabled,
  });
}

export function useRecentInvoicesQuery(tenantId: number | null, enabled: boolean) {
  return useQuery<Invoice[]>({
    queryKey: qk.invoices.list({ tenantId }),
    queryFn: () => listInvoicesByTenant(tenantId as number),
    enabled: enabled && tenantId != null,
  });
}

/** Facturé/encaissé/reste à recouvrer réels, cumul tenant (tableau de bord principal) — calculé
 * côté serveur (SchoolBillingStatsProviderAdapter#billingStats), seul capable d'exclure les factures
 * ANNULÉES et les règlements par retenue salariale (jamais de l'argent physiquement encaissé) : un
 * calcul client direct sur la liste brute des factures (ancien code) comptait les deux par erreur. */
export function useFinanceDashboardQuery(enabled: boolean) {
  return useQuery<FinanceDashboard>({
    queryKey: ["dashboard", "finance"],
    queryFn: () => getFinanceDashboard(),
    enabled,
  });
}

/** Solde de caisse cumulé depuis toujours (§retour fondateur : "ajouter une carte solde de caisse
 * cumulé" — jusqu'ici recalculé à la main avec une calculatrice, en comparant Encaissé/Dépenses/Paie
 * à chaque fois). */
export function useCashBalanceQuery(enabled: boolean) {
  return useQuery<CashBalance>({
    queryKey: ["dashboard", "cash-balance"],
    queryFn: () => getCashBalance(),
    enabled,
  });
}

/** Montant réellement encaissé (jamais une retenue avantage personnel) sur les factures
 * d'inscription/réinscription (§école publique : seule recette pertinente à afficher sur le tableau
 * de bord d'une école sans scolarité payante) — même source que la carte "Recettes d'inscription" de
 * l'écran Inscriptions & rentrée (overview-page.tsx). */
export function useEnrollmentReceiptsQuery(enabled: boolean) {
  return useQuery<{ amount: string }>({
    queryKey: ["dashboard", "enrollment-receipts"],
    queryFn: () => getEnrollmentReceipts(),
    enabled,
  });
}

/** Historique présences/absences/retards école entière des 14 derniers jours (tableau de bord
 * principal), école entière toutes classes confondues. */
export function useAttendanceHistoryQuery(enabled: boolean) {
  return useQuery<DailyAttendanceStats[]>({
    queryKey: ["dashboard", "attendance-history"],
    queryFn: () => getAttendanceHistory(),
    enabled,
  });
}

/** État financier d'un mois donné (par défaut le mois courant) : masse salariale enseignants
 * Primaire/Secondaire + personnel + avances sur salaire + cumul réel des salaires payés (tableau de
 * bord principal) — year/month pilotent le filtre par mois choisi par le comptable. */
export function useMonthlyFinancialSummaryQuery(enabled: boolean, year?: number, month?: number) {
  return useQuery<MonthlyFinancialSummary>({
    queryKey: ["dashboard", "monthly-financial-summary", year, month],
    queryFn: () => getMonthlyFinancialSummary(year, month),
    enabled,
  });
}

/** Historique des communications du tenant, le plus récent en premier (10 derniers) — pas de
 * pagination côté backend, tri/troncature côté client. */
export function useRecentCommunicationsQuery(tenantId: number | null, enabled: boolean) {
  return useQuery<Communication[], Error, Communication[]>({
    queryKey: ["dashboard", "communications", tenantId],
    queryFn: () => listCommunicationsByTenant(tenantId as number),
    enabled: enabled && tenantId != null,
    select: (data) => [...data].sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? "")).slice(0, 5),
  });
}
