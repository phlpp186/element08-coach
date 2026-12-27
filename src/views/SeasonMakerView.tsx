/**
 * /season/:person            → the season running now, or a new one
 * /season/:person?id=…       → that season
 * /season/:person?new=1      → a new one after the last
 *
 * Questions fill a first page, then the coach works on the page itself
 * (Philipp, 2026-12-27). Opened in its own tab from the plan maker, so a plan
 * with unsaved changes stays as it is; the plan maker shows the new page as
 * soon as it is stored.
 */
import { useRef, useState } from 'react';
import { SeasonEditor } from '../components/season/SeasonEditor';
import { SeasonQuestions } from '../components/season/SeasonQuestions';
import { SeasonSheet } from '../components/season/SeasonSheet';
import { saveSeasons, useSeasonPeople } from '../components/season/people';
import { navigate, useRoute } from '../hooks/useHashRoute';
import { tr, useT } from '../i18n';
import { todayIso, uid } from '../lib/e08plan';
import { nextMonday } from '../lib/planCalendar';
import { parseSeason, putSeason, seasonFor, type Season } from '../lib/season';
import { afterSeason } from '../lib/seasonMaker';
import { useAthletes, useCoachNotes } from '../lib/store';
import { useAuth } from '../lib/supabase/AuthProvider';

const UNDO = 50;

export function SeasonMakerView({ personKey }: { personKey: string }) {
  const t = useT();
  const { query } = useRoute();
  const { session, profile } = useAuth();
  const person = useSeasonPeople().find((p) => p.key === personKey);
  const athlete = useAthletes().find((a) => `a:${a.id}` === personKey);
  const note = useCoachNotes().find((n) => `s:${n.studentId}` === personKey);
  const file = useRef<HTMLInputElement>(null);
  const [past, setPast] = useState<{ id: string; list: Season[] }>({ id: '', list: [] });
  const [printing, setPrinting] = useState(false);
  const [err, setErr] = useState(false);

  if (!person)
    return (
      <main className="mx-auto max-w-4xl px-5 py-10 text-center text-textDim">
        <p className="mb-3">{personKey.startsWith('s:') && session ? t('Loading…') : t('That athlete no longer exists.')}</p>
        <button onClick={() => navigate('/athletes')} className="text-accent hover:underline">
          {t('Back to roster')}
        </button>
      </main>
    );

  const asked = query.get('id');
  const season =
    query.get('new') === '1' ? null : ((asked ? person.seasons.find((s) => s.id === asked) : seasonFor(person.seasons, todayIso())) ?? null);
  const name = person.name || t('Unnamed athlete');
  const page = `/${personKey.startsWith('a:') ? 'athletes' : 'connected'}/${personKey.slice(2)}`;
  const last = person.seasons[person.seasons.length - 1];
  const soon = nextMonday(todayIso());
  const start = last && afterSeason(last) > soon ? afterSeason(last) : soon;
  const undo = season && past.id === season.id ? past.list : [];

  /** By id only: a second season may start in the same week as another. */
  const store = (s: Season) =>
    saveSeasons(
      person.key,
      [...person.seasons.filter((x) => x.id !== s.id), s].sort((a, b) => a.start.localeCompare(b.start)),
    );
  const change = (s: Season) => {
    if (!season || s === season) return;
    setPast({ id: season.id, list: [...undo, season].slice(-UNDO) });
    store(s);
  };
  const open = (s: Season) => navigate(`/season/${personKey}?id=${encodeURIComponent(s.id)}`, { replace: true });
  const make = (s: Season) => {
    store(s);
    open(s);
    window.scrollTo(0, 0);
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    const s = parseSeason(await f.text(), () => uid('season'));
    setErr(!s);
    if (!s) return;
    saveSeasons(person.key, putSeason(person.seasons, s));
    open(s);
  };

  return (
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button onClick={() => navigate(page)} className="text-sm text-accent hover:underline">
          ← {name}
        </button>
        <h2 className="font-heading text-xl text-text">{season ? t('Season page') : t('New season page')}</h2>
        {season && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-xs text-textDim">{t('Changes are saved as you make them')}</span>
            <button
              disabled={!undo.length}
              onClick={() => {
                store(undo[undo.length - 1]);
                setPast({ id: season.id, list: undo.slice(0, -1) });
              }}
              className="pill px-3 py-1 text-sm"
            >
              {t('Undo')}
            </button>
            <button onClick={() => setPrinting(true)} title={t('In the print dialog, choose "Save as PDF"')} className="pill pill-on btn-raised px-4 py-1 text-sm">
              {t('PDF for the athlete')}
            </button>
          </div>
        )}
      </div>
      {err && (
        <p role="alert" className="text-sm text-red">
          {t('That is not a season file.')}
        </p>
      )}
      {season ? (
        <>
          <SeasonEditor key={season.id} name={name} season={season} onChange={change} />
          <div className="flex justify-end">
            <button
              onClick={() => {
                if (!confirm(tr('Remove this season page?'))) return;
                saveSeasons(
                  person.key,
                  person.seasons.filter((s) => s.id !== season.id),
                );
                navigate(page);
              }}
              className="text-sm text-red hover:underline"
            >
              {t('Remove this season page')}
            </button>
          </div>
        </>
      ) : (
        <SeasonQuestions
          name={name}
          start={start}
          competitions={athlete?.competitions ?? note?.competitions ?? []}
          goals={athlete?.goals ?? []}
          onMake={make}
          onFile={() => file.current?.click()}
        />
      )}
      <input
        ref={file}
        type="file"
        accept=".e08season,application/json"
        className="hidden"
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {printing && season && (
        <SeasonSheet name={name} coach={profile?.display_name?.trim() ?? ''} season={season} onDone={() => setPrinting(false)} />
      )}
    </main>
  );
}
