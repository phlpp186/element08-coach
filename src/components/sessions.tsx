import { useState, type ReactNode } from "react";
import {
  moveInArray,
  uid,
  type BuilderExercise,
  type BuilderSession,
  type PlanMode,
} from "../lib/e08plan";
import { ExerciseInput } from "./ExerciseInput";
import {
  defaultDoseFor,
  materializeSessionTemplate,
  recordUseByDescription,
  saveSessionTemplate,
  useSessionTemplates,
} from "../lib/library";
import { DoseChips, DoseEditor } from "./dose";
import { EFFORT_HEX } from "../lib/effortColor";
import { hexTint } from "../lib/phaseColor";
import { fill, useT, tr } from "../i18n";
import { TemplatePicker } from "./TemplatePicker";
import { useAuth } from "../lib/supabase/AuthProvider";
import { saveTemplate, useSharedTemplates } from "../lib/supabase/templateLibrary";
import {
  builderParts,
  builderSessionFromTemplate,
  modeOfType,
  templateFromSession,
  withBuilderParts,
} from "../lib/coachTemplates/portal";
import {
  groupParts,
  hasTimer,
  newPart,
  ungroupParts,
  type TemplateBlock,
} from "../lib/coachTemplates/model";
import { AddPartRow, PartCard } from "./templates/TemplateEditor";
import { missingTargets, resolveTemplate } from "../lib/coachTemplates/resolve";
import { templateTr } from "../lib/coachTemplates/tr";
import type { CoachTemplate } from "../lib/coachTemplates/model";
import type { PickableTemplate } from "../lib/templateGroups";

/** Builds the picked template's session for a day; null when it cannot be
 *  built (the coach cancelled a value an older template asked for). */
export type TemplateSessionMaker = (dayOfWeek: number) => BuilderSession | null;

/** A template from before the shared library may hold a target that is a
 *  share of a PB. A plan in the builder has no athlete, so the coach types
 *  the number for this plan. Null when they cancel. */
function askMissingTargets(tpl: CoachTemplate): Record<string, number> | null {
  const overrides: Record<string, number> = {};
  for (const m of missingTargets(resolveTemplate(tpl, {}))) {
    const raw = prompt(
      fill(
        m.unit === "s"
          ? tr("“{name}” has a {discipline} target relative to a PB. Seconds for this plan:")
          : tr("“{name}” has a {discipline} target relative to a PB. Metres for this plan:"),
        { name: tpl.name, discipline: m.discipline },
      ),
    );
    if (raw === null) return null;
    const v = Number(raw.replace(",", "."));
    if (!(v > 0)) return null;
    overrides[m.blockId] = v;
  }
  return overrides;
}

const SESSION_MODES: PlanMode[] = ["depth", "pool", "dry", "general"];

/** The session templates a coach can pick from: the shared library (the same
 *  one as the phone app) for a signed-in coach, plus any browser-only ones
 *  not moved there yet. `make` turns a picked id into the session it builds
 *  for a day, or null when it cannot (gone, or the coach cancelled a value
 *  an older template asked for). Used by "+ from template" and the plan
 *  calendar's library rail. */
export function useTemplateChoices(): {
  items: PickableTemplate[];
  make: (id: string) => TemplateSessionMaker | null;
} {
  const local = useSessionTemplates();
  const shared = useSharedTemplates();
  const { session: auth, isCoach, profile } = useAuth();
  const online = !!auth && isCoach;
  const items: PickableTemplate[] = [
    ...(online
      ? shared.map(({ template: x }) => ({
          id: `s:${x.id}`,
          name: x.name,
          mode: modeOfType(x.type),
          sub: x.sessionType,
          count: x.blocks.length,
          useCount: x.useCount,
        }))
      : []),
    ...local.map((x) => ({
      id: `l:${x.id}`,
      name: x.name,
      mode: x.mode,
      sub: x.sessionType,
      count: x.exercises.length,
      useCount: x.useCount,
    })),
  ];
  const make = (id: string): TemplateSessionMaker | null => {
    const key = id.slice(2);
    if (id.startsWith("l:")) {
      const tpl = local.find((x) => x.id === key);
      return tpl ? (day) => materializeSessionTemplate(tpl, day) : null;
    }
    const tpl = shared.find((x) => x.template.id === key)?.template;
    if (!tpl) return null;
    const overrides = askMissingTargets(tpl);
    if (!overrides) return null;
    return (day) =>
      builderSessionFromTemplate(tpl, resolveTemplate(tpl, {}, overrides), day, {
        author: profile?.display_name ?? "",
        t: templateTr(),
      });
  };
  return { items, make };
}

/** Small labelled field wrapper (shared across the builder forms). */
export function Labeled({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs text-textDim uppercase tracking-wide mb-1.5">
        {label}
        {required && <span className="text-red"> *</span>}
      </span>
      {children}
    </label>
  );
}

/** The day's list of sessions: chips that expand into the inline editor, plus
 *  an "+ session" affordance. Shared by training weeks, season weeks, and days. */
export function SessionList({
  sessions,
  editing,
  setEditing,
  onAdd,
  onChange,
  onRemove,
  onMove,
  onInsertTemplate,
  disabledText,
}: {
  sessions: BuilderSession[];
  editing: string | null;
  setEditing: (id: string | null) => void;
  onAdd: () => void;
  onChange: (id: string, patch: Partial<BuilderSession>) => void;
  onRemove: (id: string) => void;
  /** Reorder the session at `index` by `dir` (-1 up, +1 down) within THIS list.
   *  For weekday-grouped lists the parent maps the local index back into the
   *  full week array. Omit to hide the session reorder controls. */
  onMove?: (index: number, dir: -1 | 1) => void;
  /** When given (and templates exist), a "+ from template" picker appears.
   *  It lists the shared library (the same one as the phone app) for a
   *  signed-in coach, plus any browser-only templates not moved there yet. */
  onInsertTemplate?: (make: TemplateSessionMaker) => void;
  /** When set, the "+ session" button is replaced by this dim note. */
  disabledText?: string;
}) {
  const t = useT();
  const { items, make } = useTemplateChoices();
  const pick = (id: string) => {
    if (!onInsertTemplate) return;
    const maker = make(id);
    if (maker) onInsertTemplate(maker);
  };
  return (
    <div className="min-w-0 flex-1 space-y-2">
      {sessions.map((s, i) =>
        editing === s.id ? (
          <SessionEditor
            key={s.id}
            session={s}
            onChange={(patch) => onChange(s.id, patch)}
            onClose={() => setEditing(null)}
            onDelete={() => {
              onRemove(s.id);
              setEditing(null);
            }}
          />
        ) : (
          <div key={s.id} className="flex items-start gap-1.5">
            <div className="min-w-0 flex-1">
              <SessionChip session={s} onEdit={() => setEditing(s.id)} />
            </div>
            {onMove && sessions.length > 1 && (
              <div className="flex shrink-0 flex-col leading-none pt-1.5">
                <button
                  onClick={() => onMove(i, -1)}
                  disabled={i === 0}
                  className="text-[10px] text-textDim hover:text-accent disabled:opacity-25 disabled:hover:text-textDim"
                  title={t("Move up")}
                  aria-label={t("Move session up")}
                >
                  ▲
                </button>
                <button
                  onClick={() => onMove(i, 1)}
                  disabled={i === sessions.length - 1}
                  className="text-[10px] text-textDim hover:text-accent disabled:opacity-25 disabled:hover:text-textDim"
                  title={t("Move down")}
                  aria-label={t("Move session down")}
                >
                  ▼
                </button>
              </div>
            )}
          </div>
        ),
      )}
      {disabledText ? (
        <span className="text-xs text-textDim italic">{disabledText}</span>
      ) : (
        <span className="flex flex-wrap items-center gap-3">
          <button
            onClick={onAdd}
            className="text-xs text-textDim hover:text-accent"
          >
            {t("+ session")}
          </button>
          {onInsertTemplate && (
            <TemplatePicker
              triggerLabel={t("+ from template")}
              title={t("Session templates")}
              items={items}
              onPick={pick}
            />
          )}
        </span>
      )}
    </div>
  );
}

function SessionChip({
  session,
  onEdit,
}: {
  session: BuilderSession;
  onEdit: () => void;
}) {
  const t = useT();
  const exCount = session.exercises.filter((e) => e.description.trim()).length;
  const hint =
    exCount > 0
      ? `${exCount} ${exCount === 1 ? t("exercise") : t("exercises")}`
      : session.body.trim();
  return (
    <button
      onClick={onEdit}
      className="w-full text-left rounded-lg border border-border bg-abyss px-3 py-2 hover:border-accent"
    >
      <div className="text-sm text-text">
        {session.label.trim() || t("Untitled session")}
      </div>
      {hint && (
        <div className="text-xs text-textDim truncate mt-0.5">{hint}</div>
      )}
    </button>
  );
}

/** Lines another editor keeps in step with something else (the block
 *  editor's workout lines): shown as they are, changed only by ✕ and by
 *  `add`, its own "+ exercise". */
export interface LockedLines {
  hint: string;
  onRemove: (exerciseId: string) => void;
  add: ReactNode;
}

/** The inline session editor. The plan builder uses it as is; the block
 *  editor passes `locked`, `prefixes` and `extra` for the sessions a coach
 *  added to an athlete's app block. */
export function SessionEditor({
  session,
  onChange,
  onClose,
  onDelete,
  locked,
  prefixes,
  extra,
}: {
  session: BuilderSession;
  onChange: (patch: Partial<BuilderSession>) => void;
  onClose: () => void;
  onDelete: () => void;
  locked?: LockedLines;
  /** A fixed start per exercise id ("Back squat 3RM:"), shown before the
   *  input and kept on every edit. */
  prefixes?: Record<string, string>;
  /** Fields under the title (the block editor's day). */
  extra?: ReactNode;
}) {
  const t = useT();
  const { session: auth, isCoach, profile } = useAuth();
  const online = !!auth && isCoach;
  // A dry table, breathwork and a fitness programme on the session itself, as
  // in a template and in the app's plan editor. A signed-in coach adds them (the
  // app runs them, so a plan file for a stranger has no use for them); one
  // that is already there always shows.
  const { parts, canHaveProgram } = builderParts(session);
  const groups = groupParts(parts);
  const setParts = (next: TemplateBlock[]) =>
    onChange(
      withBuilderParts(session, next, {
        author: profile?.display_name ?? "",
        t: templateTr(),
      }),
    );
  const [dropping, setDropping] = useState(false);
  const [doseOpen, setDoseOpen] = useState<string | null>(null);
  const addExercise = () =>
    onChange({
      exercises: [...session.exercises, { id: uid("ex"), description: "" }],
    });
  const updateExercise = (id: string, patch: Partial<BuilderExercise>) =>
    onChange({
      exercises: session.exercises.map((e) => {
        if (e.id !== id) return e;
        const next = { ...e, ...patch };
        if (
          patch.dose !== undefined &&
          (!patch.dose || patch.dose.length === 0)
        )
          delete next.dose;
        return next;
      }),
    });
  const removeExercise = (id: string) =>
    onChange({ exercises: session.exercises.filter((e) => e.id !== id) });
  const moveExercise = (index: number, dir: -1 | 1) =>
    onChange({ exercises: moveInArray(session.exercises, index, dir) });

  return (
    <div className="rounded-lg border border-accent bg-abyss p-3 space-y-3">
      <input
        className="field"
        placeholder={t("Session title, e.g. Pool CO₂ table")}
        value={session.label}
        onChange={(e) => onChange({ label: e.target.value })}
      />
      {extra}

      {locked ? (
        <div className="space-y-2">
          <span className="block text-xs text-textDim uppercase tracking-wide">
            {t("Exercises")}
          </span>
          <p className="text-xs text-textDim">{locked.hint}</p>
          {session.exercises.map((ex, i) => (
            <div key={ex.id} className="flex gap-2 items-start">
              <span className="text-textDim text-xs font-mono w-4 shrink-0 pt-0.5">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 break-words text-sm text-text/90">
                {ex.description}
              </span>
              <button
                onClick={() => locked.onRemove(ex.id)}
                className="text-red text-sm px-1"
                title={t("Remove exercise")}
              >
                ✕
              </button>
            </div>
          ))}
          {locked.add}
        </div>
      ) : (
      /* Structured exercises (mode #2). Drop target for library chips. */
      <div
        className={`space-y-2 rounded-lg p-1 transition-colors ${
          dropping ? "outline outline-1 outline-accent bg-accent/5" : ""
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDropping(false);
          const d = e.dataTransfer.getData("text/plain");
          if (d) {
            recordUseByDescription([d]);
            const dose = defaultDoseFor(d);
            onChange({
              exercises: [
                ...session.exercises,
                { id: uid("ex"), description: d, ...(dose ? { dose } : {}) },
              ],
            });
          }
        }}
      >
        <span className="block text-xs text-textDim uppercase tracking-wide">
          {t("Exercises (optional) · drag from your library")}
        </span>
        {session.exercises.map((ex, i) => (
          <div key={ex.id} className="space-y-1">
            <div className="flex gap-2 items-center">
              <span className="text-textDim text-xs font-mono w-4 shrink-0">
                {i + 1}
              </span>
              {prefixes?.[ex.id] ? (
                <>
                  <span className="shrink-0 text-sm text-textDim">
                    {prefixes[ex.id]}
                  </span>
                  <ExerciseInput
                    value={ex.description.slice(prefixes[ex.id].length).trimStart()}
                    placeholder=""
                    onChange={(v) =>
                      updateExercise(ex.id, { description: `${prefixes[ex.id]} ${v}` })
                    }
                    onPick={(v) =>
                      updateExercise(ex.id, { description: `${prefixes[ex.id]} ${v}` })
                    }
                  />
                </>
              ) : (
                <ExerciseInput
                  value={ex.description}
                  placeholder={t("e.g. 3×25m bi-fins, 5 min rest")}
                  onChange={(v) => updateExercise(ex.id, { description: v })}
                  onPick={(v) => {
                    const dose = defaultDoseFor(v);
                    updateExercise(ex.id, {
                      description: v,
                      ...(dose && !ex.dose?.length ? { dose } : {}),
                    });
                  }}
                />
              )}
              {!prefixes?.[ex.id] && !ex.dose?.length && doseOpen !== ex.id && (
                <button
                  onClick={() => {
                    if (!ex.dose?.length)
                      updateExercise(ex.id, {
                        dose: [{ unit: "sets", value: "" }],
                      });
                    setDoseOpen(ex.id);
                  }}
                  className="shrink-0 text-xs text-textDim hover:text-accent"
                  title={t(
                    "Add a structured dose (sets, hold, rest, distance…) to this exercise",
                  )}
                >
                  + {t("dose")}
                </button>
              )}
              {session.exercises.length > 1 && (
                <div className="flex shrink-0 flex-col leading-none">
                  <button
                    onClick={() => moveExercise(i, -1)}
                    disabled={i === 0}
                    className="text-[10px] text-textDim hover:text-accent disabled:opacity-25 disabled:hover:text-textDim"
                    title={t("Move up")}
                    aria-label={t("Move exercise up")}
                  >
                    ▲
                  </button>
                  <button
                    onClick={() => moveExercise(i, 1)}
                    disabled={i === session.exercises.length - 1}
                    className="text-[10px] text-textDim hover:text-accent disabled:opacity-25 disabled:hover:text-textDim"
                    title={t("Move down")}
                    aria-label={t("Move exercise down")}
                  >
                    ▼
                  </button>
                </div>
              )}
              <button
                onClick={() => removeExercise(ex.id)}
                className="text-red text-sm px-1"
                title={t("Remove exercise")}
              >
                ✕
              </button>
            </div>
            {doseOpen === ex.id ? (
              <div className="ml-6 space-y-1.5 rounded-lg border border-border bg-panel/50 p-2">
                <DoseEditor
                  dose={ex.dose ?? []}
                  onChange={(d) => updateExercise(ex.id, { dose: d })}
                />
                <div className="flex justify-end">
                  <button
                    onClick={() => setDoseOpen(null)}
                    className="text-xs text-accent hover:underline"
                  >
                    {t("Done")}
                  </button>
                </div>
              </div>
            ) : ex.dose?.length ? (
              <div className="ml-6">
                <DoseChips dose={ex.dose} onClick={() => setDoseOpen(ex.id)} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
      )}

      {/* Add buttons as one row (1A), then the session's dry table, breathwork
          and fitness programme, one card each (2A). A signed-in coach adds a
          timer, while the session has none of that kind yet. */}
      {!locked && (
        <div className="space-y-2">
          <AddPartRow
            kinds={[
              "text",
              ...(online && !hasTimer(parts, "dry") ? (["dry"] as const) : []),
              ...(online && !hasTimer(parts, "breath") ? (["breath"] as const) : []),
              ...(online && canHaveProgram && !hasTimer(parts, "program")
                ? (["program"] as const)
                : []),
            ]}
            onAdd={(k) => (k === "text" ? addExercise() : setParts([...parts, newPart(k)]))}
          />
          {groups.map((g, i) => (
            <PartCard
              key={g.id}
              group={g}
              issues={[]}
              onChange={(blocks) =>
                setParts(ungroupParts(groups.map((y, j) => (j === i ? { ...y, blocks } : y))))
              }
              onRemove={() => setParts(ungroupParts(groups.filter((_, j) => j !== i)))}
            />
          ))}
        </div>
      )}

      {/* Free-text notes (mode #1), use either or both */}
      <div className="space-y-1">
        <span className="block text-xs text-textDim uppercase tracking-wide">
          {t("Notes / full text")}
        </span>
        <textarea
          className="field min-h-20"
          placeholder={t(
            "Or write the session in plain text: warm-up, cues, anything.",
          )}
          value={session.body}
          onChange={(e) => onChange({ body: e.target.value })}
        />
      </div>

      <div className="flex gap-2">
        <select
          className="field w-auto"
          value={session.mode}
          onChange={(e) =>
            onChange({ mode: e.target.value as BuilderSession["mode"] })
          }
        >
          {SESSION_MODES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <input
          className="field flex-1"
          placeholder={t("Type (optional), e.g. CWT, CO₂ table")}
          value={session.sessionType}
          onChange={(e) => onChange({ sessionType: e.target.value })}
        />
      </div>

      {/* Coach's target difficulty for this session, 1-10 — the same scale the
          athlete rates on, so the app can show intended-vs-actual effort. */}
      <div className="space-y-1">
        <span className="block text-xs text-textDim uppercase tracking-wide">
          {t("Target effort (optional)")}
        </span>
        <div className="flex flex-wrap gap-1">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
            const picked = session.coachTarget === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() =>
                  onChange({ coachTarget: picked ? undefined : n })
                }
                style={{
                  borderColor: EFFORT_HEX[n],
                  background: picked ? EFFORT_HEX[n] : hexTint(EFFORT_HEX[n], 0.18),
                }}
                className={`h-8 w-8 rounded-md border font-num text-sm font-bold ${
                  picked
                    ? "text-white shadow-[inset_0_0_0_2px_#fff]"
                    : "text-text hover:brightness-125"
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <button onClick={onDelete} className="text-red text-sm">
          {t("Delete")}
        </button>
        <button
          onClick={() => {
            const name = prompt(tr("Template name"), session.label.trim());
            if (name === null) return;
            // Signed in: straight into the library shared with the phone.
            // Signed out there is no cloud, so it waits in this browser and
            // moves over at the next sign-in.
            if (!online) saveSessionTemplate(name, session);
            else
              saveTemplate(templateFromSession(name, session), null).catch((e: unknown) =>
                alert(
                  `${tr("Could not save the template.")} ${e instanceof Error ? e.message : ""}`,
                ),
              );
          }}
          className="ml-auto text-xs text-textDim hover:text-accent"
          title={t(
            "Save this whole session (exercises, doses, notes) for one-click reuse via + from template",
          )}
        >
          {t("Save as template")}
        </button>
        <button
          onClick={onClose}
          className="pill pill-on btn-raised text-sm px-3 py-1.5"
        >
          {t("Done")}
        </button>
      </div>
    </div>
  );
}
