"use client";

/**
 * Formulaire de création/édition d'évaluation (AssessmentForm) et grille de saisie de notes
 * (GradeGrid) — extraits de app/(app)/grading/page.tsx pour être réutilisables depuis l'onglet
 * "Évaluations mensuelles" (app/(app)/grading/monthly/page.tsx, §censeur) sans dupliquer la logique.
 * Next.js interdit d'exporter des composants nommés depuis un fichier `page.tsx` (seuls `default`,
 * `metadata`, etc. sont autorisés) — d'où cette extraction dans un fichier de composants partagés.
 */

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "@/providers/auth-provider";
import { useBranding } from "@/providers/branding-provider";
import { hasRole } from "@/lib/auth/permissions";
import { useCachedQuery } from "@/lib/offline/use-cached-query";
import { submitGradesOfflineAware } from "@/lib/offline/submit-grades-offline-aware";
import { useGradeQueueStore } from "@/lib/offline/grade-queue-store";
import { isNetworkError } from "@/lib/api/errors";
import { isDesktop } from "@/lib/offline/desktop-runtime";
import { queueOfflineAssessment } from "@/lib/offline/desktop-assessments";
import { assignFrancaisToClass, getClass, listClassSubjects, listLevels, listPeriods, listSubjects } from "@/lib/api/academics";
import { classCycle } from "@/lib/academics-grades";
import { listTeachers } from "@/lib/api/staff";
import {
  createAssessment,
  updateAssessment,
  getGradeSheet,
  enterBulkGrades,
  validateAllGrades,
  unlockGrade,
} from "@/lib/api/grading";
import {
  ASSESSMENT_TYPE_LABEL,
  type Assessment,
  type AssessmentInput,
  type AssessmentType,
} from "@/lib/types/grading";
import type { ClasseMatiere } from "@/lib/types/academics";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input, Label, Field } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Spinner } from "@/components/ui/spinner";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { notifyError, notifySuccess } from "@/lib/feedback";

// Compare un libellé de matière en ignorant accents/casse (ex. "français", "FRANÇAIS",
// "francais" doivent tous matcher).
export function normalizeSubjectLabel(label: string | undefined): string {
  if (!label) return "";
  return label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

// "Dictée et Questions" et "Rédaction" sont des matières à part entière (pas des sous-catégories
// du Français), chacune avec son propre coefficient — §retour utilisateur : "le professeur sait la
// note de dictée et le système la multiplie par son coefficient... pour les deux il n'y a pas
// oral/écrit". Jamais de double saisie pour elles, quel que soit le type d'évaluation. Recherche par
// sous-chaîne (pas une égalité stricte) : les libellés réels embarquent la catégorie dans une forme
// parenthésée, ex. "Français (Dictée - Questions)" ou "Français (Rédaction / Composition)".
export function isSingleValueOnlySubject(subjectLabel: string | undefined): boolean {
  const normalized = normalizeSubjectLabel(subjectLabel);
  return normalized.includes("dictee") || normalized.includes("redaction");
}

// "Français" (libellé nu, sans "Dictée"/"Rédaction") n'est qu'un déclencheur d'affectation (voir
// assignFrancaisToClass côté Classes → Matières) — jamais une matière notée en tant que telle.
export function isBareFrancais(subjectLabel: string | undefined): boolean {
  return normalizeSubjectLabel(subjectLabel) === "francais";
}

/** Retrouve l'évaluation "sœur" d'une évaluation Dictée et Questions/Rédaction (§retour utilisateur :
 * "pas de case de moyenne, la note de dictée multipliée par son coefficient est sa moyenne... et
 * idem pour la rédaction") — même classe/période/date/libellé/type, matière complémentaire. `null`
 * si cette évaluation n'est pas une Dictée/Rédaction, ou si sa sœur n'a pas (encore) été créée. */
export function findFrancaisSibling(
  assessment: Assessment,
  all: Assessment[],
  subjectLabel: Map<number, string>,
): Assessment | null {
  const own = normalizeSubjectLabel(subjectLabel.get(assessment.subjectId));
  const wantOther = own.includes("dictee") ? "redaction" : own.includes("redaction") ? "dictee" : null;
  if (!wantOther) return null;
  return all.find((a) =>
    a.id !== assessment.id && a.classId === assessment.classId && a.periodId === assessment.periodId
    && a.date === assessment.date && a.label === assessment.label && a.type === assessment.type
    && normalizeSubjectLabel(subjectLabel.get(a.subjectId)).includes(wantOther)
  ) ?? null;
}

// Saisie en deux cases Orale/Écrite (censeur) sur les interrogations — une seule évaluation créée
// dans tous les cas (AssessmentForm inchangé), seule la grille de saisie (GradeGrid) affiche deux
// cases au lieu d'une. Le serveur calcule et stocke `value` comme moyenne des deux cases (voir
// GradeService), jamais recalculé côté client. `null` → une seule case, comportement actuel
// (devoirs, compositions, examens, évaluations mensuelles, et les deux matières ci-dessus).
// `singleGradeEntry` (réglage par établissement, §collège public — Tenant#singleGradeEntry) :
// désactive entièrement la case Orale/Écrite pour cette école, quel que soit le type d'évaluation —
// le Français garde sa séparation Dictée et Questions/Rédaction (mécanisme séparé, pas concerné).
function componentLabels(type: AssessmentType, subjectLabel: string | undefined, singleGradeEntry: boolean): [string, string] | null {
  if (singleGradeEntry) return null;
  if (type !== "QUIZ") return null;
  if (isSingleValueOnlySubject(subjectLabel)) return null;
  return ["Orale", "Écrite"];
}

export function AssessmentForm({ classId, yearId, initial, onCancel, onCreated, defaultType = "QUIZ" }: {
  classId: number; yearId: number | null; initial?: Assessment; onCancel: () => void; onCreated: () => void;
  /** Type figé à la création (jamais un sélecteur visible, §retour utilisateur) — "QUIZ" sur l'onglet
   * Évaluations normal, "MONTHLY" sur l'onglet Évaluations mensuelles. */
  defaultType?: AssessmentType;
}) {
  const { user } = useAuth();
  const tenantId = user?.tenantId ?? null;
  const isEdit = !!initial;
  const subjectsQuery = useCachedQuery(`class-subjects:${classId}`, () => listClassSubjects(classId), [classId]);
  const allSubjects = useCachedQuery(tenantId ? `subjects:${tenantId}` : null, () => listSubjects(), [tenantId]);
  const periodsQuery = useCachedQuery(yearId ? `periods:${yearId}` : null, () => listPeriods(yearId as number), [yearId]);
  const teachersQuery = useCachedQuery(tenantId ? `teachers-all:${tenantId}` : null, listTeachers, [tenantId]);
  const classQuery = useCachedQuery(`class:${classId}`, () => getClass(classId), [classId]);
  const levelsQuery = useCachedQuery(tenantId ? `levels:${tenantId}` : null, listLevels, [tenantId]);
  const [loading, setLoading] = useState(false);

  // Cycle de la classe : résolu par le grade précis si connu, sinon par son niveau (§retour
  // censeur — "les enseignants ont fini de saisir la note de la 10e mais lui il ne voit pas" : des
  // profs de classes collège à nomenclature libre (grade non renseigné, ex. "10ème") choisissaient
  // par erreur un trimestre primaire au lieu du semestre collège, les deux périodes coexistant sur
  // l'année — les notes saisies restent invisibles partout où le filtrage se fait par la bonne
  // période du cycle). Comme pour `ClasseService.assignFrancais` côté backend, une classe sans
  // cycle résolu reste en repli "toutes les périodes affichées".
  const classeCycle = useMemo(() => {
    const classe = classQuery.data;
    if (!classe) return null;
    const byGrade = classCycle(classe.grade);
    if (byGrade) return byGrade;
    if (classe.levelId == null) return null;
    return (levelsQuery.data ?? []).find((lvl) => lvl.id === classe.levelId)?.cycle ?? null;
  }, [classQuery.data, levelsQuery.data]);
  const visiblePeriods = useMemo(() => {
    const all = periodsQuery.data ?? [];
    if (!classeCycle) return all;
    const filtered = all.filter((p) => !p.cycle || p.cycle === classeCycle);
    // En édition, garder la période déjà enregistrée dans la liste même si son cycle ne correspond
    // plus (ex. évaluation historique mal classée) — sinon le <Select> se retrouve sur une valeur
    // absente des options et se vide silencieusement au lieu de permettre la correction.
    if (initial && !filtered.some((p) => p.id === initial.periodId)) {
      const current = all.find((p) => p.id === initial.periodId);
      if (current) return [current, ...filtered];
    }
    return filtered;
  }, [periodsQuery.data, classeCycle, initial]);

  const subjectName = useMemo(() => new Map((allSubjects.data ?? []).map((s) => [s.id, s.label])), [allSubjects.data]);
  const teacherName = useMemo(() => new Map((teachersQuery.data ?? []).map((t) => [t.id, `${t.firstName} ${t.lastName}`])), [teachersQuery.data]);
  const classSubjects: ClasseMatiere[] = subjectsQuery.data ?? [];
  // Un enseignant ne choisit que SA/SES matière(s) dans cette classe (§retour fondateur) — jamais
  // celles d'un collègue affecté à la même classe (ex. composition commune créée par l'admin).
  const isAdminOrDirector = hasRole(user, "SCHOOL_ADMIN", "DIRECTOR");
  const isTeacherRole = hasRole(user, "TEACHER");
  const roleFilteredSubjects = isTeacherRole && !isAdminOrDirector
    ? classSubjects.filter((cm) => cm.teacherId === user?.teacherId)
    : classSubjects;
  // "Dictée et Questions"/"Rédaction" ne doivent jamais être choisies directement dans cette liste
  // — "Français" (le déclencheur) reste le seul point d'entrée visible pour un professeur, sinon il
  // risque de les cocher lui-même directement (§retour utilisateur réel : "pour ces deux [matières]
  // ça ne doit plus s'afficher, sinon un professeur va le choisir"). Exception : en édition d'une
  // évaluation existante qui pointe déjà sur l'une d'elles (créée avant cette règle, ou cas
  // historique) — la garder visible plutôt que de faire disparaître la matière sélectionnée.
  const visibleClassSubjects = roleFilteredSubjects.filter((cm) =>
    !isSingleValueOnlySubject(subjectName.get(cm.subjectId)) || (isEdit && initial?.subjectId === cm.subjectId));

  const [subjectIds, setSubjectIds] = useState<string[]>(initial ? [String(initial.subjectId)] : []);
  const [subjectError, setSubjectError] = useState<string | null>(null);
  // "Français" coché seul se transforme en deux évaluations (Dictée et Questions coef 2, Rédaction
  // coef 1 — jamais le même coefficient) avant même l'envoi : demander ici UN coefficient pour "la"
  // matière n'a pas de sens et serait de toute façon ignoré (§retour utilisateur : "pourtant les deux
  // sous matières de Français n'ont pas les mêmes coefficients").
  const francaisBareSelected = subjectIds.length === 1 && isBareFrancais(subjectName.get(Number(subjectIds[0])));
  // Coefficient par matière, modifiable par l'utilisateur quand plusieurs matières sont choisies
  // (§retour utilisateur : "il ne donne pas la possibilité d'ajouter le coefficient de la matière"
  // quand toutes les matières sont cochées) — initialisé à la valeur automatique (classe puis matière)
  // mais reste éditable, par matière, avant de créer les évaluations.
  const [coefficients, setCoefficients] = useState<Record<string, string>>({});

  const schema = z.object({
    periodId: z.string().min(1, "Requis"),
    type: z.string(),
    label: z.string().trim().min(1, "Requis"),
    date: z.string(),
    coefficient: z.number(),
    maxScore: z.number().min(1),
  });
  type FormValues = z.infer<typeof schema>;

  const { handleSubmit, watch, setValue, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      periodId: initial ? String(initial.periodId) : "",
      // Nouvelle création : toujours defaultType, seul type encore proposé (§retour utilisateur,
      // "il faut juste laisser le type Interrogation") — le libellé libre (ex. "Évaluation Écrite")
      // suffit à distinguer les évaluations, le type n'est plus un choix. Une évaluation existante
      // d'un autre type (HOMEWORK/EXAM/FINAL, créée avant ce changement) garde son type en édition.
      type: initial ? initial.type : defaultType,
      label: initial?.label ?? "",
      date: initial?.date ?? "",
      coefficient: initial ? Number(initial.coefficient) : 1,
      maxScore: initial ? Number(initial.maxScore) : 20,
    },
  });
  // eslint-disable-next-line react-hooks/incompatible-library -- react-hook-form manages its own memoization
  const v = watch();

  // Coefficient d'une matière POUR CETTE CLASSE (ClasseMatiere), sinon coef par défaut de la matière.
  function coefFor(sid: string): number {
    const cm = classSubjects.find((c) => String(c.subjectId) === sid);
    if (cm?.coefficient != null && !Number.isNaN(Number(cm.coefficient))) return Number(cm.coefficient);
    const subj = (allSubjects.data ?? []).find((s) => String(s.id) === sid);
    if (subj?.coefficient != null && !Number.isNaN(Number(subj.coefficient))) return Number(subj.coefficient);
    return Number(v.coefficient) || 1;
  }

  function toggleSubject(sid: string) {
    const checking = !subjectIds.includes(sid);
    const next = checking ? [...subjectIds, sid] : subjectIds.filter((s) => s !== sid);
    setSubjectIds(next);
    setSubjectError(null);
    if (next.length === 1) {
      const c = coefFor(next[0]);
      if (c > 0) setValue("coefficient", c);
    }
    if (checking && coefficients[sid] == null) {
      setCoefficients((prev) => ({ ...prev, [sid]: String(coefFor(sid)) }));
    }
  }

  async function submit(values: FormValues) {
    if (subjectIds.length === 0) { setSubjectError("Choisissez au moins une matière"); return; }
    setLoading(true);
    try {
      // "Français" (libellé nu) n'est jamais notée directement (§retour utilisateur : "je dois plus
      // créer Dictée Question/Rédaction, moi je crée seulement Français") — à la création, elle est
      // remplacée par les deux vraies matières (Dictée et Questions / Rédaction). Si la classe ne les
      // a pas encore (première fois), on les affecte automatiquement ici même (assignFrancaisToClass,
      // déjà utilisé depuis Classes → Matières) — aucune configuration préalable à faire soi-même.
      // Non applicable en modification (une évaluation existante ne change jamais de matière).
      let effectiveSubjectIds = subjectIds;
      let lookupClassSubjects: ClasseMatiere[] = classSubjects;
      if (!isEdit) {
        const hasFrancais = subjectIds.some((sid) => isBareFrancais(subjectName.get(Number(sid))));
        if (hasFrancais) {
          let siblings = classSubjects.filter((cm) => isSingleValueOnlySubject(subjectName.get(cm.subjectId)));
          // < 2 (pas seulement === 0) : si une seule des deux matières a déjà été affectée par le
          // passé (ex. configuration partielle, ou l'autre a été retirée entre-temps) — §retour
          // utilisateur réel : "il va créer Français (Rédaction) seulement" — il ne fallait pas
          // considérer la classe comme "déjà configurée" avec une seule des deux présentes.
          // assignFrancaisToClass est idempotent par matière (vérifié : rappeler l'affectation
          // quand Rédaction existe déjà ajoute Dictée sans dupliquer ni perturber Rédaction).
          if (siblings.length < 2) {
            // assignFrancaisToClass vient tout juste de créer la/les matière(s) : leur libellé n'est
            // pas encore dans le cache local `subjectName` (chargé une fois au montage du formulaire)
            // — inutile de re-vérifier isSingleValueOnlySubject ici, on fait confiance au résultat du
            // backend, qui a déjà résolu la bonne correspondance.
            // Professeur : reprend celui déjà affecté sur "Français" lui-même (le déclencheur) si
            // possible — teacher_id est obligatoire sur une évaluation, jamais celui de l'utilisateur
            // connecté (souvent un admin, sans teacherId) qui créerait une évaluation sans professeur.
            const francaisCm = classSubjects.find((cm) => isBareFrancais(subjectName.get(cm.subjectId)));
            const assigned = await assignFrancaisToClass(classId, francaisCm?.teacherId ?? user?.teacherId ?? undefined);
            siblings = assigned;
            lookupClassSubjects = [...classSubjects, ...assigned];
            if (siblings.length === 0) {
              setSubjectError("Impossible de configurer automatiquement Dictée et Questions / Rédaction pour cette classe — vérifiez Classes → Matières.");
              setLoading(false);
              return;
            }
          }
          // Un professeur est obligatoire pour créer une évaluation — un message clair plutôt que
          // l'erreur générique du serveur si Dictée/Rédaction n'ont encore aucun professeur affecté
          // (ex. "Français" lui-même n'en a pas non plus).
          if (siblings.some((cm) => cm.teacherId == null)) {
            setSubjectError("Affectez d'abord un professeur à Dictée et Questions / Rédaction pour cette classe (Classes → Matières).");
            setLoading(false);
            return;
          }
          const others = subjectIds.filter((sid) => !isBareFrancais(subjectName.get(Number(sid))));
          effectiveSubjectIds = Array.from(new Set([...others, ...siblings.map((cm) => String(cm.subjectId))]));
        }
      }
      const multi = effectiveSubjectIds.length > 1;
      const build = (sid: string): AssessmentInput => {
        const cm = lookupClassSubjects.find((c) => String(c.subjectId) === sid);
        return {
          classId, subjectId: Number(sid), teacherId: cm?.teacherId ?? null,
          periodId: Number(values.periodId), type: values.type as AssessmentType,
          label: values.label,
          date: values.date || null,
          // cm?.coefficient en priorité (couvre les matières Dictée/Rédaction tout juste affectées
          // automatiquement ci-dessus, pas encore connues de coefFor() qui lit l'état classSubjects
          // figé au chargement du formulaire) — coefFor() reste le repli pour les autres cas.
          coefficient: multi
            ? (Number(coefficients[sid]) || (cm?.coefficient != null ? Number(cm.coefficient) : coefFor(sid)))
            : Number(values.coefficient),
          maxScore: Number(values.maxScore),
        };
      };
      if (isEdit && initial) {
        // Modification : une seule matière.
        await updateAssessment(initial.id, build(effectiveSubjectIds[0]));
      } else {
        for (const sid of effectiveSubjectIds) {
          const input = build(sid);
          try {
            await createAssessment(input);
          } catch (err) {
            // Hors-ligne sur desktop : mise en file — le seul refus possible (période clôturée
            // entre-temps) ne peut être détecté qu'à la synchro, jamais localement.
            if (isNetworkError(err) && isDesktop() && tenantId != null) {
              await queueOfflineAssessment({ ...input, etablissementId: tenantId });
            } else {
              throw err;
            }
          }
        }
      }
      onCreated();
    } catch (err) {
      notifyError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4">
      <Field>
        <Label>Matière(s) <span className="text-error-500">*</span></Label>
        <p className="text-xs text-gray-400">
          {isEdit ? "La matière ne se change pas ici (supprimez et recréez si besoin)." : "Sélectionnez plusieurs matières pour créer l'évaluation d'un coup (ex. composition)."}
        </p>
        <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
          {visibleClassSubjects.map((cm) => (
            <label key={cm.subjectId} className={`flex items-center gap-2 text-sm ${isEdit ? "opacity-60" : "cursor-pointer"}`}>
              <input type="checkbox" disabled={isEdit} checked={subjectIds.includes(String(cm.subjectId))}
                onChange={() => toggleSubject(String(cm.subjectId))}
                className="h-4 w-4 rounded border-gray-300 text-brand-600 accent-brand-600" />
              {subjectName.get(cm.subjectId) ?? `#${cm.subjectId}`}
            </label>
          ))}
        </div>
        {subjectError && <p className="text-xs text-error-600">{subjectError}</p>}
      </Field>
      {subjectIds.length > 0 && (
        <div className="rounded-lg bg-gray-50 px-3 py-2 text-sm">
          <p className="mb-1 text-xs font-medium text-gray-500">
            Enseignant(s) — affecté(s) à cette classe{(subjectIds.length > 1 || francaisBareSelected) ? " · coefficient par matière" : ""}
          </p>
          {subjectIds.map((sid) => {
            const cm = classSubjects.find((c) => String(c.subjectId) === sid);
            return (
              <div key={sid} className="flex items-center justify-between gap-2 py-0.5">
                <span className="text-gray-700">{subjectName.get(Number(sid)) ?? `#${sid}`}</span>
                <div className="flex items-center gap-2">
                  <span className={cm?.teacherId ? "text-gray-600" : "text-warning-600"}>
                    {cm?.teacherId ? (teacherName.get(cm.teacherId) ?? `#${cm.teacherId}`) : "aucun enseignant affecté"}
                  </span>
                  {subjectIds.length > 1 && (
                    <Input type="number" min={0} step={0.5} className="h-7 w-16 px-1.5 text-right"
                      value={coefficients[sid] ?? String(coefFor(sid))}
                      onChange={(e) => setCoefficients((prev) => ({ ...prev, [sid]: e.target.value }))} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {!periodsQuery.loading && visiblePeriods.length === 0 && (
        <div className="rounded-md bg-warning-50 px-3 py-2 text-sm text-warning-800">
          Aucune période pour cette année. Créez d&apos;abord des <strong>trimestres / semestres</strong> dans « Années scolaires », puis revenez ajouter l&apos;évaluation.
        </div>
      )}
      <Field>
        <Label>Période <span className="text-error-500">*</span></Label>
        <Select value={v.periodId} onChange={(e) => setValue("periodId", e.target.value)}>
          <option value="">— Choisir —</option>
          {visiblePeriods.map((p) => (<option key={p.id} value={p.id} disabled={p.closed}>{p.label}{p.closed ? " (clôturée)" : ""}</option>))}
        </Select>
        {errors.periodId && <p className="text-xs text-error-600">{errors.periodId.message}</p>}
      </Field>
      <Field>
        <Label>Type</Label>
        {/* Toujours le type figé (defaultType) à la création — seul type restant (§retour
            utilisateur) ; les compositions se créent et se notent depuis l'onglet Compositions. En
            édition, le type d'origine est affiché mais ne se change pas (comme la matière). */}
        <Select disabled value={v.type}>
          <option value={v.type}>{ASSESSMENT_TYPE_LABEL[v.type as AssessmentType]}</option>
        </Select>
      </Field>
      <Field>
        <Label>Libellé <span className="text-error-500">*</span></Label>
        {/* Toujours un texte libre, y compris pour le Français (§retour utilisateur : "dès que le
            système détecte que c'est Français au collège, il sait automatiquement que c'est Dictée
            et Questions / Rédaction") — plus besoin de choisir une catégorie ici, les deux cases de
            saisie (Dictée et Questions/Rédaction) s'affichent automatiquement dans la grille de
            notes selon le type et la matière (voir componentLabels), peu importe ce libellé. */}
        <Input value={v.label} onChange={(e) => setValue("label", e.target.value)} aria-invalid={!!errors.label} />
        {errors.label && <p className="text-xs text-error-600">{errors.label.message}</p>}
      </Field>
      <Field>
        <Label>Date</Label>
        <DatePicker value={v.date} onChange={(val) => setValue("date", val)} clearable />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field>
          <Label>Note sur</Label>
          <Input type="number" min={1} value={v.maxScore} onChange={(e) => setValue("maxScore", Number(e.target.value))} />
        </Field>
        {subjectIds.length > 1 || francaisBareSelected ? (
          <div className="flex items-end pb-2 text-xs text-gray-500">
            {francaisBareSelected
              ? "Coefficients fixés par matière (Dictée et Questions, Rédaction)."
              : "Coefficient : réglable par matière ci-dessus."}
          </div>
        ) : (
          <Field>
            <Label>Coefficient</Label>
            <Input type="number" min={0} step={0.5} value={v.coefficient} onChange={(e) => setValue("coefficient", Number(e.target.value))} />
          </Field>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Annuler</Button>
        <Button type="submit" loading={loading}>{isEdit ? "Enregistrer" : "Créer"}</Button>
      </div>
    </form>
  );
}

export function GradeGrid({ assessment, canWrite, canEditExisting, onDone }: { assessment: Assessment; canWrite: boolean; canEditExisting: boolean; onDone: () => void }) {
  // Saisie anonyme (matricule, jamais le nom) réservée au rôle Enseignant ET seulement pour les
  // compositions (type EXAM) — c'est là que l'anonymat a un sens (éviter le biais de connaître
  // l'auteur de la copie en notant une épreuve surveillée). Les évaluations mensuelles affichent
  // le nom comme les évaluations normales (§retour fondateur : "pourtant les noms des élèves
  // doivent figurer" — réglage initial du censeur sur les mensuelles annulé par le fondateur).
  const { user } = useAuth();
  const anonymous = hasRole(user, "TEACHER") && assessment.type === "EXAM";
  const tenantId = user?.tenantId ?? null;
  const { branding } = useBranding();

  // Même clé de cache que AssessmentForm (`subjects:${tenantId}`) — partagée, pas un appel réseau
  // en plus. Sert uniquement à résoudre le libellé de la matière pour `componentLabels` ci-dessous.
  const allSubjects = useCachedQuery(tenantId ? `subjects:${tenantId}` : null, () => listSubjects(), [tenantId]);
  const subjectLabel = useMemo(
    () => allSubjects.data?.find((s) => s.id === assessment.subjectId)?.label,
    [allSubjects.data, assessment.subjectId],
  );
  // Deux cases (Orale/Écrite, ou Dictée-Question/Rédaction pour le Français) au lieu d'une seule —
  // voir componentLabels ci-dessus. `null` → comportement actuel inchangé (une seule case).
  const labels = componentLabels(assessment.type, subjectLabel, branding?.singleGradeEntry ?? false);

  // Feuille de notes du module grading (élève + note existante en un seul appel) — pas
  // /academics/classes/{id}/students, qui ne liste que les inscriptions VALIDÉES et faisait
  // disparaître toute la classe dès qu'un élève avait une inscription encore PENDING (retour
  // enseignant : "je ne vois pas la liste des élèves" après avoir créé une composition).
  const sheetQuery = useCachedQuery(`grade-sheet:${assessment.id}`, () => getGradeSheet(assessment.id), [assessment.id]);
  const [values, setValues] = useState<Record<number, string>>({});
  const [valuesA, setValuesA] = useState<Record<number, string>>({});
  const [valuesB, setValuesB] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const max = Number(assessment.maxScore);

  const rows = useMemo(() => sheetQuery.data ?? [], [sheetQuery.data]);
  // Recherche d'élève (§retour utilisateur : "pouvoir rechercher l'élève et trouver sa note dans
  // cette matière") — filtre d'affichage seulement, jamais les données envoyées à save() (toujours
  // basé sur `rows` en entier, pour ne jamais perdre une note saisie puis masquée par la recherche).
  // En mode anonyme (enseignant), la recherche ne porte QUE sur le matricule — chercher par nom
  // permettrait de retrouver la copie d'un élève précis, contournant l'anonymat voulu.
  const [search, setSearch] = useState("");
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => (r.studentNumber ?? "").toLowerCase().includes(q) || (!anonymous && r.fullName.toLowerCase().includes(q)));
  }, [rows, search, anonymous]);
  const existing = useMemo(() => new Map(rows.map((r) => [r.studentId, r])), [rows]);
  const locked = rows.some((r) => r.validated);
  // Sauvegarde hors-ligne pas encore synchronisée pour CETTE évaluation (voir sync-engine.ts) — sert de
  // base d'affichage prioritaire sur `existing` : c'est le dernier état saisi par l'enseignant, même si
  // le serveur ne le connaît pas encore.
  const queuedEntry = useGradeQueueStore((s) => s.items.find((i) => i.assessmentId === assessment.id));
  const queuedByStudent = useMemo(
    () => new Map((queuedEntry?.grades ?? []).map((g) => [g.studentId, g])),
    [queuedEntry],
  );

  function valueOf(studentId: number): string {
    if (values[studentId] !== undefined) return values[studentId];
    const q = queuedByStudent.get(studentId);
    if (q?.value != null) return String(q.value);
    return existing.get(studentId)?.value ?? "";
  }
  function valueOfA(studentId: number): string {
    if (valuesA[studentId] !== undefined) return valuesA[studentId];
    const q = queuedByStudent.get(studentId);
    if (q?.valueA != null) return String(q.valueA);
    return existing.get(studentId)?.valueA ?? "";
  }
  function valueOfB(studentId: number): string {
    if (valuesB[studentId] !== undefined) return valuesB[studentId];
    const q = queuedByStudent.get(studentId);
    if (q?.valueB != null) return String(q.valueB);
    return existing.get(studentId)?.valueB ?? "";
  }
  function invalid(v: string): boolean { if (v === "") return false; const n = Number(v); return Number.isNaN(n) || n < 0 || n > max; }
  // Moyenne affichée en lecture seule à côté des deux cases (§retour censeur) — calculée en direct
  // depuis la saisie en cours ; retombe sur la moyenne déjà connue du serveur tant que rien n'a
  // encore été modifié localement.
  function averagePreview(studentId: number): string {
    const a = valueOfA(studentId);
    const b = valueOfB(studentId);
    const na = a !== "" && !invalid(a) ? Number(a) : null;
    const nb = b !== "" && !invalid(b) ? Number(b) : null;
    if (na != null && nb != null) return ((na + nb) / 2).toFixed(2);
    if (na != null) return na.toFixed(2);
    if (nb != null) return nb.toFixed(2);
    return existing.get(studentId)?.value ?? "—";
  }

  async function save() {
    setSaving(true);
    try {
      // En mode anonyme (enseignant), le message d'erreur reste sur le matricule — jamais le nom,
      // pour ne pas réintroduire la correspondance nom/copie que l'anonymat vise à éviter.
      // Notes hors barème (0–max) : jamais un échec silencieux (§retour utilisateur) — le reste de la
      // classe s'enregistre normalement, mais l'enseignant doit savoir laquelle a été ignorée et
      // pourquoi, sinon la note disparaît sans explication.
      let entries: { studentId: number; value?: number; valueA?: number; valueB?: number }[];
      let skipped: { studentId: number; studentNumber: string | null; fullName: string }[];
      if (labels) {
        const withRaw = rows.map((s) => ({
          studentId: s.studentId, studentNumber: s.studentNumber, fullName: s.fullName,
          rawA: valueOfA(s.studentId), rawB: valueOfB(s.studentId),
        }));
        skipped = withRaw.filter((e) => (e.rawA !== "" && invalid(e.rawA)) || (e.rawB !== "" && invalid(e.rawB)));
        entries = withRaw
          .filter((e) => !skipped.includes(e) && (e.rawA !== "" || e.rawB !== ""))
          .map((e) => ({
            studentId: e.studentId,
            valueA: e.rawA !== "" ? Number(e.rawA) : undefined,
            valueB: e.rawB !== "" ? Number(e.rawB) : undefined,
          }));
      } else {
        const withRaw = rows.map((s) => ({ studentId: s.studentId, studentNumber: s.studentNumber, fullName: s.fullName, raw: valueOf(s.studentId) }));
        skipped = withRaw.filter((e) => e.raw !== "" && invalid(e.raw));
        entries = withRaw
          .filter((e) => e.raw !== "" && !invalid(e.raw))
          .map((e) => ({ studentId: e.studentId, value: Number(e.raw) }));
      }
      const attempt = await submitGradesOfflineAware(assessment.id, entries);
      if (attempt.outcome === "online") {
        notifySuccess("Notes enregistrées");
        sheetQuery.refetch();
      } else {
        notifySuccess("Notes enregistrées hors-ligne — seront synchronisées à la reconnexion");
      }
      if (skipped.length > 0) {
        const label = anonymous ? "matricule(s)" : "élève(s)";
        const names = skipped.map((e) => (anonymous ? e.studentNumber : e.fullName) ?? `#${e.studentId}`).join(", ");
        notifyError(`Note hors barème (0–${max}) ignorée pour le(s) ${label} : ${names}.`);
      }
    } catch (err) { notifyError(err); } finally { setSaving(false); }
  }
  async function validate() {
    try { await validateAllGrades(assessment.id); notifySuccess("Notes validées (verrouillées)"); onDone(); }
    catch (err) { notifyError(err); }
  }
  async function unlockAll() {
    const validated = rows.filter((r) => r.validated && r.gradeId != null).map((r) => r.gradeId as number);
    try {
      await Promise.all(validated.map((id) => unlockGrade(id)));
      notifySuccess("Notes déverrouillées — correction possible");
      sheetQuery.refetch();
    } catch (err) { notifyError(err); }
  }

  if (sheetQuery.loading) return <div className="flex justify-center py-8"><Spinner /></div>;

  return (
    <div className="space-y-4">
      {queuedEntry && (
        <div className={
          "flex items-center gap-2 rounded-xl px-4 py-2 text-sm " +
          (queuedEntry.status === "failed" ? "bg-error-50 text-error-800" : "bg-info-50 text-info-800")
        }>
          <span>
            {queuedEntry.status === "failed"
              ? `Notes enregistrées hors-ligne, échec de la synchronisation : ${queuedEntry.lastError ?? "erreur inconnue"}. Voir le bandeau hors-ligne pour réessayer.`
              : "Notes enregistrées hors-ligne — en attente de synchronisation."}
          </span>
        </div>
      )}
      {locked && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-50 px-4 py-2 text-sm text-warning-800">
          <span>Notes validées et verrouillées.</span>
          {canEditExisting && <Button size="sm" variant="outline" onClick={unlockAll}>Déverrouiller</Button>}
        </div>
      )}
      {/* canWrite ajouté (§retour utilisateur) : ce message explique une limite d'ÉDITION, il n'a
          aucun sens dans la vue "Détail" (toujours canWrite=false, lecture seule forcée quel que
          soit le rôle réel) — sans cette condition, il s'affichait même quand on vient juste
          consulter, pas saisir. */}
      {canWrite && !locked && !canEditExisting && (
        <p className="rounded-xl bg-gray-50 px-4 py-2 text-xs text-gray-500">Vous pouvez saisir les notes manquantes. Une note déjà saisie n&apos;est modifiable que par la direction.</p>
      )}
      <Field>
        <Label>Rechercher {anonymous ? "(matricule)" : "un élève (nom ou matricule)"}</Label>
        <Input value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder={anonymous ? "Matricule…" : "Nom ou matricule…"} />
      </Field>
      <div className="max-h-[55vh] overflow-y-auto">
        <Table>
          <THead>
            <tr>
              <TH>Matricule</TH>
              {/* Colonne nom masquée seulement en saisie anonyme (enseignant) — §retour utilisateur :
                  les autres profils veulent le matricule ET le nom, pas l'un à la place de l'autre. */}
              {!anonymous && <TH>Élève</TH>}
              {labels ? (
                <>
                  <TH>{labels[0]}</TH>
                  <TH>{labels[1]}</TH>
                  <TH>Moyenne</TH>
                </>
              ) : (
                <TH>Note / {max}</TH>
              )}
            </tr>
          </THead>
          <TBody>
            {filteredRows.length === 0 && (
              <TR><TD colSpan={(anonymous ? 1 : 2) + (labels ? 3 : 1)} className="py-6 text-center text-gray-400">Aucun élève trouvé.</TD></TR>
            )}
            {filteredRows.map((s) => {
              const v = valueOf(s.studentId);
              const bad = invalid(v);
              const vA = valueOfA(s.studentId);
              const vB = valueOfB(s.studentId);
              const badA = invalid(vA);
              const badB = invalid(vB);
              // A grade already entered for this student is read-only unless the user may edit existing grades.
              const alreadyEntered = existing.get(s.studentId)?.value != null && existing.get(s.studentId)?.value !== "";
              const readOnly = locked || !canWrite || (alreadyEntered && !canEditExisting);
              const inputClass = (bad: boolean) =>
                `h-9 w-24 rounded-lg border px-2 text-sm outline-none disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500 ${bad ? "border-error-400 bg-error-50 text-error-700" : "border-gray-300 focus:border-brand-400"}`;
              return (
                <TR key={s.studentId}>
                  {/* Saisie anonyme (enseignant uniquement, §retour utilisateur) : l'élève écrit son
                      matricule sur sa copie, pas son nom — la colonne Élève n'existe même pas pour ce
                      rôle, pour ne jamais réintroduire la correspondance nom/copie que l'anonymat vise
                      à éviter. Les autres profils voient matricule ET nom (ils transcrivent des notes
                      déjà attribuées, pas de biais à éviter). */}
                  <TD className="font-medium text-gray-900">{s.studentNumber ?? "—"}</TD>
                  {!anonymous && <TD className="text-gray-700">{s.fullName}</TD>}
                  {labels ? (
                    <>
                      <TD>
                        <input type="number" min={0} max={max} disabled={readOnly} value={vA}
                          onChange={(e) => setValuesA((p) => ({ ...p, [s.studentId]: e.target.value }))}
                          className={inputClass(badA)} />
                      </TD>
                      <TD>
                        <input type="number" min={0} max={max} disabled={readOnly} value={vB}
                          onChange={(e) => setValuesB((p) => ({ ...p, [s.studentId]: e.target.value }))}
                          className={inputClass(badB)} />
                        {alreadyEntered && !canEditExisting && !locked && <span className="ml-2 text-[10px] text-gray-400">saisie verrouillée</span>}
                      </TD>
                      <TD className="text-sm text-gray-500">{averagePreview(s.studentId)}</TD>
                    </>
                  ) : (
                    <TD>
                      <input type="number" min={0} max={max} disabled={readOnly} value={v}
                        onChange={(e) => setValues((p) => ({ ...p, [s.studentId]: e.target.value }))}
                        className={inputClass(bad)} />
                      {alreadyEntered && !canEditExisting && !locked && <span className="ml-2 text-[10px] text-gray-400">saisie verrouillée</span>}
                    </TD>
                  )}
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
      {canWrite && !locked && (
        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
          <Button variant="secondary" onClick={save} loading={saving}>Enregistrer</Button>
          <Button onClick={validate}>Valider & verrouiller</Button>
        </div>
      )}
    </div>
  );
}

/** Grille fusionnée Dictée et Questions / Rédaction (§retour utilisateur) : une seule évaluation
 * "Français" côté enseignant, mais DEUX évaluations réelles distinctes en interne (une par matière,
 * chacune son propre coefficient) — jamais de moyenne combinée, chaque case alimente directement sa
 * propre matière/moyenne du mois. Saisie en ligne uniquement (pas de file hors-ligne, cas plus rare
 * que la double saisie Orale/Écrite générique). */
export function FrancaisGradeGrid({ dictee, redaction, canWrite, canEditExisting, onDone }: {
  dictee: Assessment; redaction: Assessment; canWrite: boolean; canEditExisting: boolean; onDone: () => void;
}) {
  const dicteeSheet = useCachedQuery(`grade-sheet:${dictee.id}`, () => getGradeSheet(dictee.id), [dictee.id]);
  const redactionSheet = useCachedQuery(`grade-sheet:${redaction.id}`, () => getGradeSheet(redaction.id), [redaction.id]);
  const [valuesDictee, setValuesDictee] = useState<Record<number, string>>({});
  const [valuesRedaction, setValuesRedaction] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const maxDictee = Number(dictee.maxScore);
  const maxRedaction = Number(redaction.maxScore);

  // La liste des élèves est la même pour les deux évaluations (même classe) — on prend celle qui a
  // répondu en premier, jamais besoin de les fusionner élève par élève.
  const rows = useMemo(() => dicteeSheet.data ?? redactionSheet.data ?? [], [dicteeSheet.data, redactionSheet.data]);
  const existingDictee = useMemo(() => new Map((dicteeSheet.data ?? []).map((r) => [r.studentId, r])), [dicteeSheet.data]);
  const existingRedaction = useMemo(() => new Map((redactionSheet.data ?? []).map((r) => [r.studentId, r])), [redactionSheet.data]);
  const locked = (dicteeSheet.data ?? []).some((r) => r.validated) || (redactionSheet.data ?? []).some((r) => r.validated);

  const [search, setSearch] = useState("");
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => (r.studentNumber ?? "").toLowerCase().includes(q) || r.fullName.toLowerCase().includes(q));
  }, [rows, search]);

  function valueOfDictee(studentId: number): string {
    if (valuesDictee[studentId] !== undefined) return valuesDictee[studentId];
    return existingDictee.get(studentId)?.value ?? "";
  }
  function valueOfRedaction(studentId: number): string {
    if (valuesRedaction[studentId] !== undefined) return valuesRedaction[studentId];
    return existingRedaction.get(studentId)?.value ?? "";
  }
  function invalid(v: string, max: number): boolean { if (v === "") return false; const n = Number(v); return Number.isNaN(n) || n < 0 || n > max; }

  async function save() {
    setSaving(true);
    try {
      const dicteeEntries = rows
        .map((s) => ({ studentId: s.studentId, fullName: s.fullName, raw: valueOfDictee(s.studentId) }));
      const redactionEntries = rows
        .map((s) => ({ studentId: s.studentId, fullName: s.fullName, raw: valueOfRedaction(s.studentId) }));
      const skippedDictee = dicteeEntries.filter((e) => e.raw !== "" && invalid(e.raw, maxDictee));
      const skippedRedaction = redactionEntries.filter((e) => e.raw !== "" && invalid(e.raw, maxRedaction));
      const validDictee = dicteeEntries
        .filter((e) => e.raw !== "" && !invalid(e.raw, maxDictee))
        .map((e) => ({ studentId: e.studentId, value: Number(e.raw) }));
      const validRedaction = redactionEntries
        .filter((e) => e.raw !== "" && !invalid(e.raw, maxRedaction))
        .map((e) => ({ studentId: e.studentId, value: Number(e.raw) }));
      if (validDictee.length > 0) await enterBulkGrades(dictee.id, validDictee);
      if (validRedaction.length > 0) await enterBulkGrades(redaction.id, validRedaction);
      notifySuccess("Notes enregistrées");
      dicteeSheet.refetch();
      redactionSheet.refetch();
      const skipped = [...skippedDictee, ...skippedRedaction];
      if (skipped.length > 0) {
        const names = Array.from(new Set(skipped.map((e) => e.fullName))).join(", ");
        notifyError(`Note hors barème ignorée pour : ${names}.`);
      }
    } catch (err) { notifyError(err); } finally { setSaving(false); }
  }
  async function validate() {
    try {
      await validateAllGrades(dictee.id);
      await validateAllGrades(redaction.id);
      notifySuccess("Notes validées (verrouillées)");
      onDone();
    } catch (err) { notifyError(err); }
  }
  async function unlockAll() {
    const ids = [
      ...(dicteeSheet.data ?? []).filter((r) => r.validated && r.gradeId != null).map((r) => r.gradeId as number),
      ...(redactionSheet.data ?? []).filter((r) => r.validated && r.gradeId != null).map((r) => r.gradeId as number),
    ];
    try {
      await Promise.all(ids.map((id) => unlockGrade(id)));
      notifySuccess("Notes déverrouillées — correction possible");
      dicteeSheet.refetch();
      redactionSheet.refetch();
    } catch (err) { notifyError(err); }
  }

  if (dicteeSheet.loading || redactionSheet.loading) return <div className="flex justify-center py-8"><Spinner /></div>;

  return (
    <div className="space-y-4">
      {locked && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-50 px-4 py-2 text-sm text-warning-800">
          <span>Notes validées et verrouillées.</span>
          {canEditExisting && <Button size="sm" variant="outline" onClick={unlockAll}>Déverrouiller</Button>}
        </div>
      )}
      <Field>
        <Label>Rechercher un élève (nom ou matricule)</Label>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom ou matricule…" />
      </Field>
      <div className="max-h-[55vh] overflow-y-auto">
        <Table>
          <THead>
            <tr>
              <TH>Matricule</TH>
              <TH>Élève</TH>
              <TH>Dictée et Questions / {maxDictee}</TH>
              <TH>Rédaction / {maxRedaction}</TH>
            </tr>
          </THead>
          <TBody>
            {filteredRows.length === 0 && (
              <TR><TD colSpan={4} className="py-6 text-center text-gray-400">Aucun élève trouvé.</TD></TR>
            )}
            {filteredRows.map((s) => {
              const vD = valueOfDictee(s.studentId);
              const vR = valueOfRedaction(s.studentId);
              const badD = invalid(vD, maxDictee);
              const badR = invalid(vR, maxRedaction);
              const alreadyD = existingDictee.get(s.studentId)?.value != null && existingDictee.get(s.studentId)?.value !== "";
              const alreadyR = existingRedaction.get(s.studentId)?.value != null && existingRedaction.get(s.studentId)?.value !== "";
              const readOnlyD = locked || !canWrite || (alreadyD && !canEditExisting);
              const readOnlyR = locked || !canWrite || (alreadyR && !canEditExisting);
              const inputClass = (bad: boolean) =>
                `h-9 w-24 rounded-lg border px-2 text-sm outline-none disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500 ${bad ? "border-error-400 bg-error-50 text-error-700" : "border-gray-300 focus:border-brand-400"}`;
              return (
                <TR key={s.studentId}>
                  <TD className="font-medium text-gray-900">{s.studentNumber ?? "—"}</TD>
                  <TD className="text-gray-700">{s.fullName}</TD>
                  <TD>
                    <input type="number" min={0} max={maxDictee} disabled={readOnlyD} value={vD}
                      onChange={(e) => setValuesDictee((p) => ({ ...p, [s.studentId]: e.target.value }))}
                      className={inputClass(badD)} />
                  </TD>
                  <TD>
                    <input type="number" min={0} max={maxRedaction} disabled={readOnlyR} value={vR}
                      onChange={(e) => setValuesRedaction((p) => ({ ...p, [s.studentId]: e.target.value }))}
                      className={inputClass(badR)} />
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
      {canWrite && !locked && (
        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
          <Button variant="secondary" onClick={save} loading={saving}>Enregistrer</Button>
          <Button onClick={validate}>Valider & verrouiller</Button>
        </div>
      )}
    </div>
  );
}
