import { describe, expect, it } from 'vitest';
import { newPart, type TemplateBlock } from '../coachTemplates/model';
import { builderParts, withBuilderParts } from '../coachTemplates/portal';
import { templateTr } from '../coachTemplates/tr';
import { normalizePlan, emptyWeek, type BuilderSession } from '../e08plan';
import { builderToDefinition, definitionToBuilder, isAppPlan } from '../planLibrary';
import { parseKg } from '../../components/templates/TemplateEditor';

// A start weight and "↑ auto" on a plan builder session's fitness program
// (option B of the app repo's docs/mockups/auto-weights-options.html): the
// app's player applies them, so the builder only has to carry them.

const card = (): TemplateBlock => ({
  ...newPart('program'),
  reps: 3,
  exercise: {
    kind: 'program',
    items: [{ name: 'Back squat', workSec: 0, reps: 6, repsHigh: 8, restSec: 150, exerciseId: 'back-squat', startKg: 40, autoStep: 1.25 }],
  },
});

function session(): BuilderSession {
  const s: BuilderSession = { id: 'sess-1', dayOfWeek: 0, label: 'Gym', body: '', exercises: [], mode: 'general', sessionType: '' };
  return { ...s, ...withBuilderParts(s, [card()], { author: 'Coach', t: templateTr('en') }) };
}

describe('start weight and ↑ auto in the plan builder', () => {
  it('go into the workout her phone runs and read back into the card', () => {
    const s = session();
    const w = s.app?.workout as unknown as { blocks: { items: Record<string, unknown>[] }[] };
    expect(w.blocks[0].items[0]).toMatchObject({ id: 'back-squat', startKg: 40, autoStep: 1.25 });
    expect(w.blocks[0].items[0]).not.toHaveProperty('kg');
    const part = builderParts(s).parts[0];
    expect(part.exercise.kind === 'program' && part.exercise.items[0]).toMatchObject({ startKg: 40, autoStep: 1.25 });
  });

  it('survive the library save and keep the plan in the builder', () => {
    const plan = normalizePlan({ name: 'Gym', startDate: '2026-11-30', weeks: [{ ...emptyWeek(), sessions: [session()] }] });
    const def = builderToDefinition(plan, 1, null, '2026-11-29T10:00:00Z');
    expect(isAppPlan(def)).toBe(false);
    const { library: _stamp, ...appSide } = def;
    const back = definitionToBuilder(appSide).weeks[0].sessions[0];
    const part = builderParts(back).parts[0];
    expect(part.exercise.kind === 'program' && part.exercise.items[0]).toMatchObject({ startKg: 40, autoStep: 1.25 });
  });

  it('reads a typed start weight with a dot or a comma', () => {
    expect(parseKg('62.5')).toBe(62.5);
    expect(parseKg('62,5')).toBe(62.5);
    expect(parseKg(' ')).toBeNull();
    expect(parseKg('-5')).toBeNull();
    expect(parseKg('abc')).toBeNull();
  });
});
