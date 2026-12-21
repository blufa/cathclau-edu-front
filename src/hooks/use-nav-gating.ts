"use client";

import { usePathname } from "next/navigation";
import { NAVIGATION, flattenNav, type NavItem } from "@/config/navigation";
import { useAuth } from "@/providers/auth-provider";
import { useBranding } from "@/providers/branding-provider";
import { isNavItemAllowed } from "@/lib/auth/permissions";
import { useQuery } from "@/hooks/use-query";
import { getActiveModules } from "@/lib/api/modules";
import { getLatestSubscription } from "@/lib/api/platform";
import { useCashierSessionGate } from "@/hooks/use-cashier-session-gate";

/**
 * Filtrage par rôle + verrouillage par module de la navigation — logique partagée entre la sidebar
 * et les barres d'onglets (`route-tabs.tsx`) pour qu'un onglet soit caché/grisé exactement comme le
 * serait le lien sidebar correspondant (voir §5 risque 1 du plan de refonte admin).
 */
export function useNavGating() {
  const { user } = useAuth();
  const { branding } = useBranding();
  const isPublicSchool = branding?.publicSchool ?? false;
  const pathname = usePathname();

  // Lien actif = le href le PLUS SPÉCIFIQUE (le plus long) qui préfixe l'URL courante, parmi TOUS les
  // liens de la navigation (même principe que route-tabs.tsx) — pas un simple "startsWith" par item
  // isolé, qui ferait rester "Évaluations & notes" (/grading) sur-ligné en même temps qu'une page sœur
  // comme /grading/monthly ou /grading/report-cards, puisque ces URLs partagent le même préfixe sans
  // être des pages enfants les unes des autres (§retour utilisateur : "l'autre menu est toujours
  // sélectionné").
  const bestHref = flattenNav(NAVIGATION.flatMap((section) => section.items)).reduce<string | null>((best, { href }) => {
    const matches = pathname === href || pathname.startsWith(`${href}/`);
    if (!matches) return best;
    return best === null || href.length > best.length ? href : best;
  }, null);

  const isActive = (href?: string) => !!href && href === bestHref;
  const isItemActive = (item: NavItem): boolean =>
    isActive(item.href) || (item.children?.some((c) => isActive(c.href)) ?? false);

  // SUPER_ADMIN voit toute la navigation (tests & supervision) ; les autres rôles ne voient que
  // les sections que leurs rôles/permissions autorisent (isNavItemAllowed, partagé avec
  // global-search.tsx et route-tabs.tsx). Les sections vides sont retirées.
  const filterItem = (item: NavItem): NavItem | null => {
    if (!isNavItemAllowed(user, item, isPublicSchool)) return null;
    if (item.children?.length) {
      const kids = item.children.map(filterItem).filter((c): c is NavItem => c !== null);
      if (kids.length === 0) return null;
      return { ...item, children: kids };
    }
    return item;
  };
  const sections = NAVIGATION.map((section) => ({
    ...section,
    items: section.items.map(filterItem).filter((i): i is NavItem => i !== null),
  })).filter((section) => section.items.length > 0);

  // Les entrées gated par module sont grisées quand le module n'est pas actif pour le tenant
  // (ex. essai terminé) ; un abonnement PENDING verrouille tous les modules fonctionnels.
  const modulesQuery = useQuery(() => getActiveModules(), []);
  const activeModules = modulesQuery.data ? new Set(modulesQuery.data) : null;

  const subQuery = useQuery(() => getLatestSubscription(), []);
  const paymentRequired = subQuery.data?.status === "PENDING";

  // Barrière caisse (§angles morts comptables) : même règle que le backend (PaymentService,
  // MonthlyExpenseSheetService) — un item `cashGate` est grisé tant que l'utilisateur n'a pas ouvert
  // sa caisse. Tant que l'état n'est pas encore connu (chargement), on n'affiche pas de faux positif.
  // Sans école effective (SUPER_ADMIN hors impersonation, "Plateforme") la barrière ne s'applique pas
  // du tout — aucune caisse à ouvrir pour une école qui n'est pas choisie.
  const { sessionOpen, loading: sessionLoading } = useCashierSessionGate();
  const hasEffectiveTenant = user?.tenantId != null;

  const isDisabled = (item: NavItem) => {
    if (item.cashGate && hasEffectiveTenant && !sessionLoading && !sessionOpen) return true;
    if (!item.module) return false;
    if (paymentRequired) return true;
    // Pas encore chargé, ou aucun module provisionné (ex. seed sans lignes de module) : on affiche
    // les menus plutôt que de tout verrouiller — on ne grise que si l'ensemble actif est positivement connu.
    if (activeModules === null || activeModules.size === 0) return false;
    return !activeModules.has(item.module);
  };

  return { sections, isActive, isItemActive, isDisabled, isPublicSchool };
}
