import type { LucideIcon } from "lucide-react";
import {
  Award,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  Copy,
  CreditCard,
  IdCard,
  FileBarChart,
  FileText,
  GraduationCap,
  History,
  Landmark,
  LayoutDashboard,
  Layers,
  Library,
  MessagesSquare,
  Newspaper,
  School,
  Settings,
  Gauge,
  HandCoins,
  PiggyBank,
  ShieldAlert,
  NotebookPen,
  Banknote,
  Briefcase,
  Bus,
  Receipt,
  Trash2,
  TrendingUp,
  UserSearch,
  Users,
  Wallet,
  Webhook,
} from "lucide-react";
import type { RoleCode } from "@/lib/types/enums";

/** Functional module codes, mirroring the backend ModuleCode enum. */
export type ModuleCode =
  | "IAM" | "STUDENTS" | "STAFF" | "ACADEMICS" | "ATTENDANCE" | "GRADING"
  | "BILLING" | "PAYMENTS" | "WEBHOOKS" | "REPORT_CARD" | "COMMUNICATION"
  | "EXPENSES" | "ACCOUNTING" | "STUDENT_CARDS";

export interface NavItem {
  label: string;
  /** Omitted for pure parent items that only group children. */
  href?: string;
  icon?: LucideIcon;
  /** Roles allowed to see this item — réservé aux identités système (SUPER_ADMIN, DPE_ADMIN,
   * TEACHER/PARENT/STUDENT en libre-service) qui ne passent pas par le catalogue de permissions.
   * Omitted = visible à tout utilisateur authentifié. */
  roles?: RoleCode[];
  /** Permissions (au moins une) qui donnent accès à cet item, y compris pour un rôle personnalisé
   * sans code fixe (créé via /users/roles). Quand `permissions` est précisé, c'est LUI qui fait foi
   * (même si `roles` est aussi précisé) — un rôle listé ne peut jamais court-circuiter une permission
   * explicitement révoquée à un utilisateur précis (écran "Privilèges"). `roles` ne sert alors que
   * d'étiquette indicative ; il redevient décisif seul, en l'absence de `permissions`. Voir
   * isNavItemAllowed (lib/auth/permissions.ts). */
  permissions?: string[];
  /** Rôles système exclus même si `permissions` matche — ex. eleve:read est aussi accordé à PARENT
   * pour son propre portail (/students/me), pas pour la page admin « Élèves » (liste complète). */
  excludeRoles?: RoleCode[];
  /** Backend ModuleCode gating this item. Omitted = always available (not module-gated). */
  module?: ModuleCode;
  /** Grisé tant que l'utilisateur n'a pas de session de caisse ouverte (voir useNavGating) — pour les
   * écrans de dépense/décaissement guichet, même barrière que le backend (PaymentService,
   * MonthlyExpenseSheetService). */
  cashGate?: boolean;
  /** Caché pour une école publique (Tenant#publicSchool) — voir RoleGate#hideForPublicSchool
   * (lib/auth/permissions.ts), même champ, dupliqué ici car NavItem n'étend pas RoleGate. */
  hideForPublicSchool?: boolean;
  /** Optional collapsible sub-menu. */
  children?: NavItem[];
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

/** Sidebar structure mirroring the backend modules; items are filtered by the user's roles. */
export const NAVIGATION: NavSection[] = [
  {
    title: "Pilotage",
    items: [
      // excludeRoles TEACHER : eleve:read est aussi accordé à l'Enseignant (pour consulter ses élèves
      // en évaluation/présence), ce qui lui ouvrirait sinon ce tableau de bord général d'école — qui
      // ne lui est pas destiné (§1.3 cahier des charges, "l'enseignant ne doit voir que son espace").
      { label: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard, roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT", "SECRETARY"], permissions: ["eleve:read", "facture:read"], excludeRoles: ["PARENT", "TEACHER"] },
      { label: "Vision Fondateur", href: "/founder", icon: TrendingUp, roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["dashboard:direction"], hideForPublicSchool: true },
      { label: "Rapports & analytique", href: "/reports", icon: Gauge, roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT"], permissions: ["dashboard:admin"] },
    ],
  },
  {
    title: "Scolarité",
    items: [
      {
        label: "Inscriptions & rentrée", icon: ClipboardList, module: "STUDENTS",
        children: [
          { label: "Inscriptions", href: "/enrollments", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["inscription:read"], excludeRoles: ["PARENT"], module: "STUDENTS" },
          { label: "Nouvelle inscription", href: "/enrollments/bulk-family", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["inscription:create"], module: "STUDENTS", cashGate: true },
          // §retour comptable : "le parent demande la 7ème, il doit payer combien pour commencer ?" —
          // frais d'inscription/réinscription + 1ère tranche de mensualité, sans détour par la page
          // Frais scolaires ni commencer une inscription juste pour voir le prix. ACCOUNTANT ajouté ici
          // volontairement, contrairement aux autres enfants de cette section (chaque enfant est filtré
          // indépendamment, voir use-nav-gating.ts).
          { label: "Combien pour démarrer ?", href: "/enrollments/cost-preview", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "ACCOUNTANT"], permissions: ["frais_scolaire:read"], module: "STUDENTS" },
          // Page déplacée sous /enrollments (seule porte d'entrée désormais, retirée de la barre
          // Communication : y naviguer depuis "Inscription et rentrée" ne doit pas faire sauter sur la
          // barre d'onglets Communication, §retour utilisateur "ce n'est pas normal").
          { label: "Suivi des paiements", href: "/enrollments/payment-status", icon: Wallet, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "ACCOUNTANT"], permissions: ["communication:send"], module: "STUDENTS" },
          { label: "Réinscription (rentrée)", href: "/enrollments/re-enrollment", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["inscription:create"], module: "STUDENTS", cashGate: true },
          { label: "Mouvements & attente", href: "/enrollments/movements", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["inscription:read"], excludeRoles: ["PARENT"], module: "STUDENTS" },
          { label: "Tableau de la rentrée", href: "/enrollments/overview", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["inscription:read"], excludeRoles: ["PARENT"], module: "STUDENTS" },
        ],
      },
      // excludeRoles TEACHER : même raison que "Tableau de bord" ci-dessus — eleve:read ne doit pas
      // lui ouvrir l'annuaire élèves complet de l'école, seulement ses propres classes (/my-classes).
      { label: "Élèves", href: "/students", icon: GraduationCap, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["eleve:read"], excludeRoles: ["PARENT", "TEACHER"], module: "STUDENTS" },
      { label: "Parents", href: "/parents", icon: Users, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["parent:manage"], excludeRoles: ["PARENT"], module: "STUDENTS" },
      { label: "Cartes scolaires (badges)", href: "/student-cards", icon: IdCard, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["carte:manage"], module: "STUDENT_CARDS" },
      // §retour comptable : vérifier les élèves probablement en double (même prénom/nom élève et même
      // nom de famille d'un parent), en comparant leur facturation réelle — jamais de suppression
      // automatique.
      // Réservé au SUPER_ADMIN (§retour utilisateur) : suppression de fiche élève, risque trop
      // sensible pour le laisser au personnel d'école — pas de `permissions` ici, qui court-
      // circuiterait la restriction pour quiconque détient "eleve:read".
      { label: "Doublons élèves", href: "/duplicate-students", icon: Copy, roles: ["SUPER_ADMIN"], module: "STUDENTS" },
      // Nettoyage des factures à 0 GNF créées avant le correctif §billing/fondation — même restriction
      // SUPER_ADMIN et même raison (suppression définitive de factures, action sensible).
      { label: "Factures fantômes", href: "/invoices-cleanup", icon: Trash2, roles: ["SUPER_ADMIN"], module: "STUDENTS" },
      {
        label: "Personnel", icon: Briefcase, module: "STAFF",
        children: [
          { label: "Enseignants", href: "/teachers", roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["enseignant:read"], module: "STAFF" },
          { label: "Personnel administratif", href: "/teachers/staff", roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["personnel:read"], module: "STAFF" },
        ],
      },
      { label: "Guichet d'accueil", href: "/guichet", icon: Receipt, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "ACCOUNTANT"], permissions: ["eleve:read"], excludeRoles: ["PARENT", "TEACHER"], hideForPublicSchool: true },
      // classe:read est aussi accordé à l'Enseignant (pour son propre usage, voir /my-classes) : on
      // l'exclut ici pour ne pas dupliquer l'entrée de menu — mais tout autre rôle (ex. Comptable) à
      // qui l'admin accorde classe:read voit maintenant bien cet item (avant : uniquement rôles fixes,
      // la permission seule ne suffisait pas).
      { label: "Classes", href: "/classes", icon: School, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["classe:read"], excludeRoles: ["TEACHER"], module: "ACADEMICS" },
      // TEACHER retiré (§retour utilisateur) : la page admin laisse parcourir l'emploi du temps de
      // N'IMPORTE QUELLE classe/enseignant — un enseignant ne doit voir QUE le sien, déjà affiché sur
      // son propre tableau de bord (/dashboard/enseignant).
      { label: "Emploi du temps", href: "/timetable", icon: CalendarDays, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["emploi:read"], excludeRoles: ["STUDENT"], module: "ACADEMICS" },
      // Page dédiée aux événements du calendrier (pas de gestion d'année scolaire, contrairement à
      // « Année scolaire & calendrier ») — seul écran auquel le responsable pédagogique a accès pour
      // programmer réunions/sorties, sans les droits plus larges de gestion des années scolaires.
      { label: "Calendrier des événements", href: "/calendar", icon: CalendarRange, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "RESPONSABLE_PEDAGOGIQUE"], permissions: ["evenement:manage"], module: "ACADEMICS" },
      { label: "Transport", href: "/transport", icon: Bus, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["transport:manage"] },
      // Recherche cross-tenant volontairement restreinte aux rôles système (données d'autres écoles).
      { label: "Annuaire inter-écoles", href: "/directory", icon: UserSearch, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"] },
    ],
  },
  {
    title: "Pédagogie",
    items: [
      { label: "Présences", href: "/attendance", icon: CalendarCheck, roles: ["SCHOOL_ADMIN", "DIRECTOR", "TEACHER", "SECRETARY"], permissions: ["presence:read"], excludeRoles: ["PARENT", "STUDENT"], module: "ATTENDANCE" },
      { label: "Cahier de textes", href: "/lessons", icon: NotebookPen, roles: ["SCHOOL_ADMIN", "DIRECTOR", "TEACHER"], permissions: ["cahier:manage"] },
      // §retour utilisateur : "Evaluation normale, composition normale, bulletin normal comme menu
      // séparé" — liens de menu autonomes, pas un groupe à `children` (qui ne s'affiche jamais comme
      // sous-menu dépliable dans la sidebar : un groupe pointe vers un seul lien plat, voir
      // sidebar.tsx). Mêmes gates qu'avant leur promotion depuis le groupe "Notes & bulletins".
      { label: "Évaluations & notes", href: "/grading", icon: BookOpen, roles: ["SCHOOL_ADMIN", "DIRECTOR", "TEACHER"], permissions: ["note:read"], excludeRoles: ["PARENT", "STUDENT"], module: "GRADING" },
      { label: "Compositions", href: "/grading/compositions", icon: GraduationCap, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "TEACHER"], permissions: ["note:read"], excludeRoles: ["PARENT", "STUDENT"], module: "GRADING" },
      { label: "Bulletins", href: "/grading/report-cards", icon: FileText, roles: ["SCHOOL_ADMIN", "DIRECTOR", "TEACHER"], permissions: ["bulletin:read"], excludeRoles: ["PARENT", "STUDENT"], module: "REPORT_CARD" },
      { label: "Conseil de classe", href: "/grading/validation", icon: Award, roles: ["SCHOOL_ADMIN", "DIRECTOR", "RESPONSABLE_PEDAGOGIQUE", "TEACHER"], permissions: ["bulletin:read"], excludeRoles: ["PARENT", "STUDENT"], module: "REPORT_CARD" },
      // §censeur : diagnostic de niveau en cours d'année, jamais mélangé aux évaluations/bulletins
      // officiels — même raison de lien autonome que ci-dessus.
      { label: "Évaluations mensuelles", href: "/grading/monthly", icon: CalendarClock, roles: ["SCHOOL_ADMIN", "DIRECTOR", "TEACHER"], permissions: ["note:read"], excludeRoles: ["PARENT", "STUDENT"], module: "GRADING" },
      { label: "Bulletins mensuels", href: "/grading/monthly-report-cards", icon: FileBarChart, roles: ["SCHOOL_ADMIN", "DIRECTOR", "TEACHER"], permissions: ["bulletin:read"], excludeRoles: ["PARENT", "STUDENT"], module: "REPORT_CARD" },
      { label: "Devoirs", href: "/assignments", icon: ClipboardList, roles: ["SCHOOL_ADMIN", "DIRECTOR", "TEACHER"], permissions: ["devoir:manage"] },
      {
        label: "Vie scolaire", icon: ShieldAlert,
        children: [
          { label: "Discipline", href: "/student-life/discipline", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "TEACHER"], permissions: ["discipline:manage"] },
          { label: "Santé / Infirmerie", href: "/student-life/health", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "TEACHER"], permissions: ["sante:read", "sante:manage"] },
        ],
      },
      { label: "Cours en ligne", href: "/courses", icon: BookOpen, roles: ["SCHOOL_ADMIN", "DIRECTOR", "RESPONSABLE_PEDAGOGIQUE", "TEACHER"], permissions: ["cours:manage"], excludeRoles: ["PARENT", "STUDENT"] },
    ],
  },
  {
    title: "Finances",
    items: [
      {
        label: "Facturation", icon: FileText, module: "BILLING", hideForPublicSchool: true,
        children: [
          { label: "Factures élèves", href: "/invoices", permissions: ["facture:read"], excludeRoles: ["PARENT"], module: "BILLING" },
          { label: "Frais scolaires", href: "/invoices/fees", permissions: ["frais_scolaire:read"], module: "BILLING" },
          { label: "Règles de facturation", href: "/invoices/rules", permissions: ["regle_facturation:read"], module: "BILLING" },
          // §retour comptable, analyse de production : surplus laissé par un transfert vers une classe
          // moins chère, jamais perdu mais jamais visible nulle part avant cet écran (10 élèves, 100 000
          // GNF non régularisés trouvés dans un export).
          { label: "Surplus de transfert", href: "/class-transfer-refunds", permissions: ["facture:update"], module: "BILLING" },
        ],
      },
      {
        label: "Encaissements", icon: CreditCard, module: "PAYMENTS", hideForPublicSchool: true,
        children: [
          { label: "Paiements", href: "/payments", roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT"], permissions: ["paiement:read"], excludeRoles: ["PARENT"], module: "PAYMENTS" },
          // Vue jour par jour, tous canaux confondus, pour le contrôle mensuel du fondateur
          // (§angles morts comptables) — indépendante du fait que les frais soient réglés par tranche.
          { label: "Encaissements par jour", href: "/payments/daily", roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT"], permissions: ["paiement:read"], module: "PAYMENTS" },
          { label: "Journal du jour", href: "/payments/journal", roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT"], permissions: ["dashboard:admin"], module: "PAYMENTS" },
          // "Reçus" (§retour comptable, point 26 ; onglet "Transactions fournisseur" retiré ensuite)
          // est masquée du menu — jugée redondante avec Paiements/Encaissements par jour pour l'usage
          // courant — mais la page reste intacte et accessible par URL directe si besoin (même
          // traitement que "Comptabilité").
        ],
      },
      // Sortie du sous-menu "Encaissements" (§retour comptable) : élément de niveau supérieur comme
      // "Dépenses"/"Paie" — usage quotidien au guichet, le comptable ne doit pas avoir à déplier un
      // sous-menu pour le retrouver. Route déplacée hors de /payments (plus "/payments/cashier-session")
      // pour échapper à la fois à la barre d'onglets partagée de PaymentsLayout (Paiements/Encaissements
      // par jour/Reçus — qui n'ont plus de sens ici, cet élément n'est plus un onglet de cette section)
      // et au sur-lignage involontaire de "Encaissements" dans la sidebar (isActive matche par préfixe
      // d'URL, donc toute route sous /payments/... activait aussi ce groupe, voir useNavGating).
      { label: "Session de caisse", href: "/cashier-session", icon: Wallet, roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT", "SECRETARY"], permissions: ["paiement:create"], module: "PAYMENTS", hideForPublicSchool: true },
      // Dépôts comptable → fondateur, avec validation explicite et SMS bidirectionnel (§5 cahier des
      // charges) — depot:read suffit pour voir l'entrée (comptable ET fondateur l'ont tous deux),
      // le bouton "Nouveau dépôt"/les actions Valider-Rejeter se gèrent ensuite dans la page elle-même
      // selon depot:create/depot:valider (voir isNavItemAllowed : permissions fait foi seul).
      { label: "Dépôts de fonds", href: "/cash-deposits", icon: HandCoins, permissions: ["depot:read"], module: "PAYMENTS", hideForPublicSchool: true },
      // "Comptabilité" (module SYSCOHADA complet) est masquée du menu — jugée redondante avec
      // Budget & subventions / Dépenses pour l'usage courant — mais son code/ses pages restent
      // intacts et accessibles par URL directe si besoin (décision utilisateur, pas de suppression).
      // Refonte du budget (§retour comptable, point 31) : remplace le sous-menu "Budget & subventions"
      // (Budget annuel prévisionnel + Subventions + Dépenses à onglets) par un lien unique vers la
      // nouvelle page de fiches de dépense mensuelles. "Budget annuel" (désormais /budget/annual) et
      // "Subventions" (/budget/grants) restent intacts, juste plus mis en avant dans le menu.
      { label: "Dépenses", href: "/budget", icon: PiggyBank, roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT"], permissions: ["depense:create"], module: "EXPENSES", cashGate: true, hideForPublicSchool: true },
      { label: "Paie", href: "/payroll", icon: Banknote, roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT"], permissions: ["paie:manage"], hideForPublicSchool: true },
    ],
  },
  {
    title: "Communication",
    items: [
      {
        label: "Messagerie & annonces", icon: MessagesSquare,
        children: [
          { label: "Messages", href: "/communications", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "TEACHER"], permissions: ["communication:send"], module: "COMMUNICATION" },
          { label: "Annonces", href: "/communications/announcements", roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY", "TEACHER"], permissions: ["annonce:manage"] },
          { label: "Modèles", href: "/communications/templates", roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["modele:manage"], module: "COMMUNICATION" },
        ],
      },
    ],
  },
  {
    title: "Mon espace",
    items: [
      { label: "Mon tableau de bord", href: "/dashboard/enseignant", icon: Gauge, roles: ["TEACHER"] },
      { label: "Mes classes", href: "/my-classes", icon: GraduationCap, roles: ["TEACHER"] },
      { label: "Ma paie", href: "/my-payslips", icon: Banknote, roles: ["TEACHER"] },
      { label: "Mes enfants", href: "/children", icon: Users, roles: ["PARENT"] },
      { label: "Mes résultats", href: "/my-results", icon: Award, roles: ["STUDENT"] },
      { label: "Cours en ligne", href: "/courses", icon: BookOpen, roles: ["PARENT", "STUDENT"] },
    ],
  },
  {
    title: "Plateforme",
    items: [
      { label: "Tableau de bord", href: "/platform/dashboard", icon: Gauge, roles: ["SUPER_ADMIN"] },
      { label: "Écoles", href: "/platform/tenants", icon: Building2, roles: ["SUPER_ADMIN"] },
      { label: "Utilisateurs", href: "/platform/users", icon: Users, roles: ["SUPER_ADMIN"] },
      { label: "Abonnements", href: "/platform/subscriptions", icon: CreditCard, roles: ["SUPER_ADMIN"] },
      { label: "Plans", href: "/platform/plans", icon: Layers, roles: ["SUPER_ADMIN"] },
      { label: "Frais plateforme", href: "/platform/frais", icon: Banknote, roles: ["SUPER_ADMIN"] },
      { label: "Préfectures DPE/DCE", href: "/platform/prefectures", icon: Landmark, roles: ["SUPER_ADMIN"] },
      { label: "Blog", href: "/platform/blog/posts", icon: Newspaper, roles: ["SUPER_ADMIN", "REDACTEUR"] },
      { label: "Intégrité des données", href: "/platform/data-integrity", icon: ShieldAlert, roles: ["SUPER_ADMIN"] },
    ],
  },
  {
    title: "DPE / DCE",
    items: [
      { label: "Tableau de bord", href: "/dpe/dashboard", icon: Gauge, roles: ["DPE_ADMIN"] },
      { label: "Écoles du périmètre", href: "/dpe/schools", icon: Building2, roles: ["DPE_ADMIN"] },
      { label: "Alertes", href: "/dpe/alerts", icon: ShieldAlert, roles: ["DPE_ADMIN"] },
    ],
  },
  {
    title: "Mon abonnement",
    items: [
      {
        label: "Abonnement",
        icon: CreditCard,
        roles: ["SCHOOL_ADMIN", "DIRECTOR", "ACCOUNTANT"],
        permissions: ["abonnement:read"],
        children: [
          { label: "Vue d'ensemble", href: "/subscription" },
          { label: "Factures d'abonnement", href: "/subscription/invoices" },
        ],
      },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "Année scolaire & calendrier", href: "/academic-years", icon: CalendarRange, roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["annee:manage"] },
      { label: "Référentiels", href: "/referentials", icon: Library, roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["niveau:manage", "salle:manage", "matiere:manage"] },
      { label: "Documents & modèles", href: "/documents", icon: FileText, roles: ["SCHOOL_ADMIN", "DIRECTOR", "SECRETARY"], permissions: ["document:manage", "document:generate"], hideForPublicSchool: true },
      {
        label: "Utilisateurs & Rôles", icon: Users,
        // Gate explicite sur le groupe lui-même (pas seulement ses enfants) : filet de sécurité si un
        // futur enfant est ajouté ici sans son propre gate — sans ce filet, isNavItemAllowed traite
        // l'absence de roles/permissions comme "visible par tous" (voir permissions.ts).
        roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["user:read", "role:read"],
        children: [
          { label: "Utilisateurs", href: "/users", roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["user:read"] },
          { label: "Rôles & permissions", href: "/users/roles", roles: ["SCHOOL_ADMIN"], permissions: ["role:read"] },
        ],
      },
      {
        label: "Intégrations", icon: Webhook, hideForPublicSchool: true,
        roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["biometrique:manage", "webhook:manage"],
        children: [
          { label: "Biométrie", href: "/biometric", roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["biometrique:manage"] },
          { label: "Webhooks", href: "/biometric/webhooks", roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["webhook:manage"], module: "WEBHOOKS" },
        ],
      },
      // §retour fondateurs, contrôle anti-fraude comptable (A3) : journal append-only des actions
      // sensibles (inscriptions, factures, exonérations, clôtures de caisse…), réservé à la direction.
      { label: "Journal d'audit", href: "/audit-logs", icon: History, roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["audit:read"], hideForPublicSchool: true },
      // §retour fondateurs, détecteur B3 : écarts statistiques entre comptables de la même école.
      { label: "Écarts entre comptables", href: "/accountant-anomaly-alerts", icon: TrendingUp, roles: ["SCHOOL_ADMIN", "DIRECTOR"], permissions: ["audit:read"], hideForPublicSchool: true },
      // Pas encore couvert par le catalogue de permissions (§task paramètres tenant).
      { label: "Paramètres", href: "/settings", icon: Settings, roles: ["SCHOOL_ADMIN"] },
    ],
  },
];

/** Flattens nav items (incl. children) to leaf entries that have an href — used by global search. */
export function flattenNav(items: NavItem[]): { label: string; href: string }[] {
  const out: { label: string; href: string }[] = [];
  for (const item of items) {
    if (item.href) out.push({ label: item.label, href: item.href });
    if (item.children) out.push(...flattenNav(item.children));
  }
  return out;
}
