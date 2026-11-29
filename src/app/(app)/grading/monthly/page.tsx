"use client";

/**
 * Évaluations mensuelles (§censeur) : diagnostic de niveau en cours d'année, saisi dans la période
 * semestrielle/trimestrielle en cours (pas une nouvelle période — seul le TYPE change, voir
 * AssessmentType.MONTHLY) mais toujours tenu séparé des écrans "Évaluations & notes" normaux (page
 * dédiée, jamais un onglet de plus sur /grading) — "il ne faut pas les mélanger avec la liste des
 * évaluations normales". Alimente le bulletin mensuel (/grading/monthly-report-cards).
 */

import { Fragment, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { hasAnyPermission, hasRole } from "@/lib/auth/permissions";
import { useCachedQuery } from "@/lib/offline/use-cached-query";
import { listAcademicYears, listClasses, listSubjects } from "@/lib/api/academics";
import { getTeacherSubjects } from "@/lib/api/staff";
import { deleteAssessment, getAssessmentGradeSheetPdfObjectUrl, listAssessmentsByClass } from "@/lib/api/grading";
import type { Assessment } from "@/lib/types/grading";
import {
  AssessmentForm,
  GradeGrid,
  FrancaisGradeGrid,
  findFrancaisSibling,
  normalizeSubjectLabel,
} from "@/components/grading/assessment-editor";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/input";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { FilePreview } from "@/components/ui/file-preview";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/spinner";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Pagination } from "@/components/ui/pagination";
import { Reveal } from "@/components/public/reveal";
import { confirmAction, notifyError, notifySuccess } from "@/lib/feedback";
import { formatDate } from "@/lib/format";

const MONTHS_FR = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
function monthKeyOf(a: Assessment): string {
  return a.date ? a.date.slice(0, 7) : "sans-date";
}
function monthLabelOf(key: string): string {
  if (key === "sans-date") return "Sans date";
  const [y, m] = key.split("-");
  return `${MONTHS_FR[Number(m) - 1] ?? m} ${y}`;
}

export default function MonthlyEvaluationsPage() {
  const { user } = useAuth();
  const canWrite = hasRole(user, "SCHOOL_ADMIN", "DIRECTOR", "TEACHER") || hasAnyPermission(user, ["evaluation:create"]);
  const canEditExisting = hasRole(user, "SCHOOL_ADMIN", "DIRECTOR") || hasAnyPermission(user, ["note:unlock"]);
  // Un enseignant ne saisit/modifie/supprime que SES évaluations (§retour fondateur) — il garde la
  // vue de celles des collègues (colonnes "Détail"/PDF), jamais l'écriture.
  const isAdminOrDirector = hasRole(user, "SCHOOL_ADMIN", "DIRECTOR");
  const isTeacherRole = hasRole(user, "TEACHER");
  function canWriteAssessment(a: Assessment): boolean {
    if (!canWrite) return false;
    if (isAdminOrDirector || !isTeacherRole) return true;
    return a.teacherId != null && a.teacherId === user?.teacherId;
  }

  const yearsQuery = useCachedQuery("academic-years", listAcademicYears, []);
  const years = useMemo(() => yearsQuery.data ?? [], [yearsQuery.data]);
  const defaultYearId = years.find((y) => y.current)?.id ?? years[0]?.id ?? null;
  const [yearId, setYearId] = useState<number | null>(null);
  const effectiveYearId = yearId ?? defaultYearId;

  const classesQuery = useCachedQuery(
    effectiveYearId ? `classes:${effectiveYearId}` : null,
    () => listClasses(effectiveYearId as number),
    [effectiveYearId],
  );
  // Un enseignant ne choisit une évaluation mensuelle QUE pour les classes où il enseigne
  // réellement (§retour fondateur) — même restriction que sur /grading.
  const lockToOwnClasses = isTeacherRole && !isAdminOrDirector && user?.teacherId != null;
  const teacherSubjectsQuery = useCachedQuery(
    lockToOwnClasses ? `teacher-subjects:${user!.teacherId}` : null,
    () => getTeacherSubjects(user!.teacherId as number),
    [lockToOwnClasses, user?.teacherId],
  );
  const classes = useMemo(() => {
    const all = classesQuery.data ?? [];
    if (!lockToOwnClasses) return all;
    const allowedIds = new Set((teacherSubjectsQuery.data ?? []).map((s) => s.classId));
    return all.filter((c) => allowedIds.has(c.id));
  }, [classesQuery.data, lockToOwnClasses, teacherSubjectsQuery.data]);
  const classOptions: SearchableOption[] = useMemo(
    () => classes.map((c) => ({ value: String(c.id), trigger: c.label, label: c.label, searchText: c.label })),
    [classes],
  );
  // Lien direct depuis l'espace enseignant : /grading/monthly?class=ID préselectionne la classe
  // (même mécanisme que /grading, §retour utilisateur : "les prof doit les voir sur leur portail").
  const searchParams = useSearchParams();
  const [selectedClassId, setClassId] = useState<number | null>(() => {
    const c = searchParams.get("class");
    return c ? Number(c) : null;
  });
  // Enseignant avec une seule classe : pas de choix à faire, elle est sélectionnée pour lui.
  const classId = selectedClassId ?? (lockToOwnClasses && classes.length === 1 ? classes[0].id : null);

  const tenantId = user?.tenantId ?? null;
  // Rafraîchie aussi après la création d'une évaluation (voir onCreated) : "Français" peut
  // auto-provisionner Dictée et Questions/Rédaction à la volée, sinon ces nouvelles matières
  // restent absentes de ce cache et s'affichent "#<id>" au lieu de leur nom dans la liste.
  const subjectsQuery = useCachedQuery(tenantId ? `subjects:${tenantId}` : null, () => listSubjects(), [tenantId]);
  const subjectLabel = useMemo(() => new Map((subjectsQuery.data ?? []).map((s) => [s.id, s.label])), [subjectsQuery.data]);

  const assessmentsQuery = useCachedQuery(classId ? `assessments-class:${classId}` : null, () => listAssessmentsByClass(classId as number), [classId]);
  const monthly = useMemo(() => (assessmentsQuery.data ?? []).filter((a) => a.type === "MONTHLY"), [assessmentsQuery.data]);
  // Filtre par mois (§retour utilisateur : "sur la liste des évaluations que ce soit mensuelle ou
  // normale il faut le filtrer par mois") — utile pour sauter directement à un mois précis plutôt
  // que de parcourir les pages.
  const [searchMonth, setSearchMonth] = useState<string>("");
  const distinctMonths = useMemo(
    () => [...new Set(monthly.map((a) => monthKeyOf(a)))].sort((a, b) => b.localeCompare(a)),
    [monthly]);
  const filteredMonthly = useMemo(
    () => (searchMonth ? monthly.filter((a) => monthKeyOf(a) === searchMonth) : monthly),
    [monthly, searchMonth]);
  const groups = useMemo(() => {
    const map = new Map<string, Assessment[]>();
    for (const a of filteredMonthly) {
      const key = monthKeyOf(a);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredMonthly]);

  // Pagination du tableau (§retour utilisateur) — par mois, pas par ligne individuelle d'évaluation.
  const GROUPS_PER_PAGE = 10;
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(groups.length / GROUPS_PER_PAGE));
  const effectivePage = Math.min(page, totalPages - 1);
  const pagedGroups = useMemo(
    () => groups.slice(effectivePage * GROUPS_PER_PAGE, (effectivePage + 1) * GROUPS_PER_PAGE),
    [groups, effectivePage],
  );

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Assessment | null>(null);
  const [gradingFor, setGradingFor] = useState<Assessment | null>(null);
  // "Détail" (§retour utilisateur) : voir la liste élèves+notes sans passer par la saisie.
  const [detailFor, setDetailFor] = useState<Assessment | null>(null);
  // Français (Dictée et Questions / Rédaction) : deux évaluations réelles distinctes fusionnées dans
  // une seule grille de saisie (§retour utilisateur), jamais de moyenne combinée.
  const [gradingPair, setGradingPair] = useState<{ dictee: Assessment; redaction: Assessment } | null>(null);
  const [detailPair, setDetailPair] = useState<{ dictee: Assessment; redaction: Assessment } | null>(null);
  function francaisPairFor(a: Assessment): { dictee: Assessment; redaction: Assessment } | null {
    const sibling = findFrancaisSibling(a, assessmentsQuery.data ?? [], subjectLabel);
    if (!sibling) return null;
    const isDictee = normalizeSubjectLabel(subjectLabel.get(a.subjectId)).includes("dictee");
    return isDictee ? { dictee: a, redaction: sibling } : { dictee: sibling, redaction: a };
  }
  const [gradeSheetUrl, setGradeSheetUrl] = useState<string | null>(null);
  const [gradeSheetLoadingId, setGradeSheetLoadingId] = useState<number | null>(null);

  async function openGradeSheet(a: Assessment) {
    setGradeSheetLoadingId(a.id);
    try { setGradeSheetUrl(await getAssessmentGradeSheetPdfObjectUrl(a.id)); }
    catch (err) { notifyError(err); } finally { setGradeSheetLoadingId(null); }
  }

  function handleDelete(a: Assessment) {
    confirmAction({
      title: "Supprimer l'évaluation mensuelle", message: `Supprimer « ${a.label} » et ses notes ?`,
      confirmLabel: "Supprimer", danger: true,
      onConfirm: async () => {
        try { await deleteAssessment(a.id); notifySuccess("Évaluation supprimée"); assessmentsQuery.refetch(); }
        catch (err) { notifyError(err); }
      },
    });
  }

  return (
    <div className="space-y-6">
      <Reveal y={12}>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">Évaluations mensuelles</h1>
        <p className="text-sm text-gray-500">
          Contrôle de niveau en cours d&apos;année, distinct des évaluations normales — alimente le{" "}
          <a href="/grading/monthly-report-cards" className="text-brand-600 hover:underline">bulletin mensuel</a>,
          jamais la moyenne du semestre.
        </p>
      </Reveal>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48">
          <Label>Année</Label>
          <Select value={effectiveYearId ?? ""} onChange={(e) => setYearId(e.target.value ? Number(e.target.value) : null)}>
            {years.map((y) => (<option key={y.id} value={y.id}>{y.label}{y.current ? " (courante)" : ""}</option>))}
          </Select>
        </div>
        <div className="w-56">
          <Label>Classe</Label>
          {lockToOwnClasses && classes.length <= 1 ? (
            <p className="flex h-11 items-center rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-600">
              {classes[0]?.label ?? "Aucune classe affectée"}
            </p>
          ) : (
            <SearchableSelect
              value={classId != null ? String(classId) : ""}
              options={classOptions}
              onChange={(v) => setClassId(v ? Number(v) : null)}
              triggerClassName="w-full justify-between px-3"
            />
          )}
        </div>
        {classId && distinctMonths.length > 0 && (
          <div className="w-44">
            <Label>Mois</Label>
            <Select value={searchMonth} onChange={(e) => setSearchMonth(e.target.value)}>
              <option value="">Tous les mois</option>
              {distinctMonths.map((m) => (<option key={m} value={m}>{monthLabelOf(m)}</option>))}
            </Select>
          </div>
        )}
        {classId && canWrite && (
          <Button onClick={() => setCreating(true)} leftSection={<Plus className="h-4 w-4" />}>Nouvelle évaluation mensuelle</Button>
        )}
      </div>

      {!classId ? (
        <p className="rounded-xl bg-gray-50 px-4 py-8 text-center text-sm text-gray-400">Sélectionnez une classe.</p>
      ) : assessmentsQuery.loading ? (
        <div className="flex justify-center py-12"><Spinner /></div>
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Évaluation</TH>
              <TH className="hidden sm:table-cell">Matière</TH>
              <TH className="hidden sm:table-cell">Barème</TH>
              <TH className="hidden sm:table-cell">Date</TH>
              <TH className="text-right">Actions</TH>
            </tr>
          </THead>
          <TBody>
            {groups.length === 0 && (
              <TR><TD colSpan={100} className="py-10 text-center text-gray-400">Aucune évaluation mensuelle.</TD></TR>
            )}
            {pagedGroups.map(([monthKey, evals]) => (
              <Fragment key={monthKey}>
                <TR>
                  <TD colSpan={100} className="bg-gray-50 font-semibold text-gray-700">
                    {monthLabelOf(monthKey)}
                    <span className="ml-2 font-normal text-gray-400">
                      {evals.length} évaluation{evals.length > 1 ? "s" : ""}
                    </span>
                  </TD>
                </TR>
                {evals.map((a) => (
                  <TR key={a.id}>
                    {/* La matière apparaît toujours ici, jamais seulement dans la colonne "Matière"
                        ci-dessous (masquée sur mobile, §retour utilisateur : "il faut mettre cette
                        matière pour qu'on sache sur la liste que c'est pour cette matière") — le
                        libellé libre de l'évaluation ne mentionne pas forcément la matière. */}
                    <TD className="font-medium text-gray-900">
                      {a.label}
                      <p className="mt-0.5 text-xs font-normal text-gray-400 sm:hidden">
                        {subjectLabel.get(a.subjectId) ?? `#${a.subjectId}`}
                      </p>
                    </TD>
                    <TD className="hidden sm:table-cell">{subjectLabel.get(a.subjectId) ?? `#${a.subjectId}`}</TD>
                    <TD className="hidden sm:table-cell">/ {a.maxScore}</TD>
                    <TD className="hidden sm:table-cell">{formatDate(a.date)}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        {canWriteAssessment(a) && (
                          <Button size="sm" onClick={() => {
                            const pair = francaisPairFor(a);
                            if (pair) setGradingPair(pair); else setGradingFor(a);
                          }}>Saisir les notes</Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => {
                          const pair = francaisPairFor(a);
                          if (pair) setDetailPair(pair); else setDetailFor(a);
                        }}>Détail</Button>
                        <Button size="sm" variant="ghost" loading={gradeSheetLoadingId === a.id} onClick={() => openGradeSheet(a)}>PDF</Button>
                        {canWriteAssessment(a) && <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>Modifier</Button>}
                        {isAdminOrDirector && <Button size="sm" variant="ghost" className="text-error-600" onClick={() => handleDelete(a)}>Suppr.</Button>}
                      </div>
                    </TD>
                  </TR>
                ))}
              </Fragment>
            ))}
          </TBody>
        </Table>
      )}
      {groups.length > 0 && (
        <Pagination page={effectivePage} totalPages={totalPages} totalElements={groups.length} onPageChange={setPage} />
      )}

      {classId && (
        <>
          <Modal open={creating} onClose={() => setCreating(false)} title="Nouvelle évaluation mensuelle">
            <AssessmentForm classId={classId} yearId={effectiveYearId} defaultType="MONTHLY" onCancel={() => setCreating(false)}
              onCreated={async () => {
                // Même raison que /grading (voir son onCreated) : attendre le rafraîchissement
                // des matières avant de fermer/notifier, pour que Dictée/Rédaction
                // auto-provisionnées soient déjà connues de componentLabels/findFrancaisSibling.
                await subjectsQuery.refetch();
                await assessmentsQuery.refetch();
                setCreating(false);
                notifySuccess("Évaluation mensuelle créée");
              }} />
          </Modal>
          <Modal open={!!editing} onClose={() => setEditing(null)} title="Modifier l'évaluation mensuelle">
            {editing && (
              <AssessmentForm classId={classId} yearId={effectiveYearId} initial={editing} defaultType="MONTHLY" onCancel={() => setEditing(null)}
                onCreated={async () => {
                  await subjectsQuery.refetch();
                  await assessmentsQuery.refetch();
                  setEditing(null);
                  notifySuccess("Évaluation modifiée");
                }} />
            )}
          </Modal>
          <Modal open={!!gradingFor} onClose={() => setGradingFor(null)} title={`Notes — ${gradingFor?.label ?? ""}`}>
            {gradingFor && <GradeGrid assessment={gradingFor} canWrite={canWriteAssessment(gradingFor)} canEditExisting={canEditExisting} onDone={() => setGradingFor(null)} />}
          </Modal>
          <Modal open={!!gradingPair} onClose={() => setGradingPair(null)} title="Notes — Français (Dictée et Questions / Rédaction)">
            {gradingPair && <FrancaisGradeGrid dictee={gradingPair.dictee} redaction={gradingPair.redaction}
              canWrite={canWriteAssessment(gradingPair.dictee) || canWriteAssessment(gradingPair.redaction)}
              canEditExisting={canEditExisting} onDone={() => setGradingPair(null)} />}
          </Modal>
          <Modal open={!!detailPair} onClose={() => setDetailPair(null)} title="Détail — Français (Dictée et Questions / Rédaction)">
            {detailPair && <FrancaisGradeGrid dictee={detailPair.dictee} redaction={detailPair.redaction}
              canWrite={false} canEditExisting={false} onDone={() => setDetailPair(null)} />}
          </Modal>
          <Modal open={!!detailFor} onClose={() => setDetailFor(null)} title={`Détail — ${detailFor?.label ?? ""}`}>
            {detailFor && <GradeGrid assessment={detailFor} canWrite={false} canEditExisting={false} onDone={() => setDetailFor(null)} />}
          </Modal>
          <FilePreview url={gradeSheetUrl} title="Fiche de notes" open={gradeSheetUrl != null} onClose={() => setGradeSheetUrl(null)} autoPrint />
        </>
      )}
    </div>
  );
}
