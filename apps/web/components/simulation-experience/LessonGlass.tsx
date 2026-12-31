'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { barWords, frameFor, GLOW, hasRecord, leadOf, notesSaid, popShown, readingMs, type Lead, noteWords, shortly, unitOf, type Area, type LessonChoice, type LessonLayout, type LessonMarker, type LessonNotes } from '@/lib/lesson-layout/lessonLayout';
import { setLessonAudioSettings } from '@/lib/lessonAudioSettings';
import { useLessonAudioSettings } from '../simulations/shared/LessonNarrationControls';
import { ACCEPTANCE_HOOKS } from './acceptanceHooks';
import styles from './LessonGlass.module.css';

export interface LessonGlassProps {
  layout: LessonLayout;
  onChoice(id: string): void;
  onBack(): void;
  /** Also shows the next part of a reason. */
  onNext(): void;
  /** Does the step for the child, when `next.help` offers it. */
  onHelp?: () => void;
  onRestart?: () => void;
  /** Asked before restarting, e.g. "Start again from Stop 1?". */
  confirmRestart?: string;
  /** Says the current line again. Without it, Repeat shows the words again. */
  onRepeat?: () => void;
  /** Turn on once the chapter speaks. */
  sound?: boolean;
  onEnterVr?: () => void;
  /** Something the child or teacher must know, such as VR not starting. It stays until OK is pressed. */
  alert?: string;
  onAlertRead?: () => void;
  /** The part of the lesson no panel covers. The camera must keep the work inside it. */
  onClearArea?: (area: Area, width: number, height: number) => void;
}
type Spot = 'host' | 'notes';

/** Two folding cards of dark glass with a clear middle, or one slim bar on a small screen. Chapters only pass data. */
export default function LessonGlass(props: LessonGlassProps) {
  const { layout, onClearArea, alert, onRepeat } = props;
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<readonly [number, number] | null>(null);
  const [folded, setFolded] = useState({ left: false, right: false });
  const [view, setView] = useState<'lesson' | 'more' | 'stops'>('lesson');
  const [stopShown, setStopShown] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [again, setAgain] = useState(false);
  /** Repeat makes the pop-up come in once more. */
  const [calls, setCalls] = useState(0);
  const guided = layout.guided === true;
  const frame = size && frameFor(...size, guided);
  const leads = useLead(layout);
  // On a small screen what is behind More takes the place of Go on, so then the bar leads.
  const lead = leads === 'next' && view !== 'lesson' && frame && frame.kind !== 'cards' ? 'card' : leads;
  const pulse = usePulse(lead, `${layout.step} ${layout.guide.now} ${layout.instruction}`);

  useLayoutEffect(() => {
    const box = root.current!;
    const measure = () => setSize(old => (old?.[0] === box.clientWidth && old[1] === box.clientHeight ? old : [box.clientWidth, box.clientHeight]));
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    measure();
    return () => watch.disconnect();
  }, []);
  useEffect(() => { if (size) onClearArea?.(frameFor(...size, guided).clear, ...size); }, [size, guided, onClearArea]);

  // Hands-on steps fold the cards; when there is something to read they open.
  const { step, kind, host } = layout;
  const compares = Boolean(layout.compare);
  useLayoutEffect(() => {
    setFolded(guided ? { left: true, right: !compares } : { left: kind === 'do', right: kind === 'do' });
    setView('lesson');
    setStopShown(null);
    setAsking(false);
  }, [step, kind, guided, compares]);
  // A result must stay in view until the child goes on, so the notes open by themselves.
  const { settled } = layout;
  useLayoutEffect(() => { if (settled && kind === 'do') setFolded(now => ({ ...now, right: false })); }, [settled, step, kind]);
  useLayoutEffect(() => { setAgain(false); }, [step, host.words]);

  const cards = frame?.kind === 'cards';
  const { note, noteRef, show, clear } = usePop(root, cards === true, guided);
  const latest = layout.notes?.rows.filter(({ values }) => values.length > 0) ?? [];
  const noteKey = latest.map(row => noteWords(row, layout.notes?.columns));
  const before = useRef({ step: '', host: '', notes: [] as readonly string[] });
  const fresh = noteKey.find(words => !before.current.notes.includes(words));
  useEffect(() => {
    const was = before.current;
    before.current = { step, host: host.words, notes: noteKey };
    // What was found, or a hint, passes over the pop-up and goes to its card; then the pop-up is back.
    if (was.step !== step) clear();
    else if (guided && (kind !== 'do' || layout.settled)) clear(); // the words are in the card, beside what was pressed
    else if (host.said && was.host !== host.words) {
      if (guided) show(shortly(host.words), 'notes');
      else if (fresh && !layout.settled) show(fresh, 'notes');
      else show(shortly(host.words), 'host');
    }
  }, [step, kind, guided, host.words, host.said, layout.settled, noteKey, fresh, show, clear]);

  useSnugFit(root);

  const repeat = () => { setAgain(true); setView('lesson'); onRepeat?.(); clear(); setCalls(count => count + 1); };
  const tools = <Tools {...props} asking={asking} setAsking={setAsking} repeat={repeat} />;
  const stopsButton = (
    <button type="button" className={styles.link} aria-expanded={view === 'stops'} onClick={() => { setStopShown(null); setView(view === 'stops' ? 'lesson' : 'stops'); }} data-testid={ACCEPTANCE_HOOKS.stageTitle}>
      {unitOf(layout)} {layout.stop + 1} of {layout.stops.length}
    </button>
  );
  const stops = <Stops layout={layout} shown={stopShown} setShown={setStopShown} />;
  const says = alert
    ? <div className={styles.alert} role="alert" data-spot="host"><p>{alert}</p><button type="button" className={styles.chip} onClick={props.onAlertRead}>OK</button></div>
    : null;

  const replying = Boolean(host.said && layout.compare && layout.notes && !layout.settled);
  // A finished hands-on step has nothing left to press but Go on; a small screen keeps Play again behind More.
  const acts = !(layout.settled && kind === 'do') && layout.choices.length > 0;
  const tucked = kind === 'done' && (frame?.kind === 'phone' || frame?.kind === 'low');
  // Numbers to compare must be in view while the words are about them.
  const numbers = layout.settled && kind === 'do' && layout.notes?.columns ? layout.notes : null;
  const vars = frame ? { '--side': `${frame.size}px`, '--margin': `${frame.margin}px`, '--tall': `${frame.tall}px`, '--pop': `${frame.pop}px`, '--right': `${frame.right.size}px`, '--right-tall': `${frame.right.tall}px`, '--middle': `${frame.middle}px`, '--beat': `${GLOW.beat}s`, '--beats': GLOW.beats } as CSSProperties : undefined;
  return (
    <div ref={root} className={styles.lesson} data-testid="lesson-glass" data-kind={frame?.kind} data-step={kind} data-tint={layout.tint} data-guided={guided || undefined} data-leads={lead ?? undefined} data-pulse={lead ? pulse : undefined} style={vars}>
      {frame && cards && guided && (
        <>
          <aside className={`${styles.glass} ${styles.card} ${styles.left}`} aria-label="Your task" data-panel data-more={!folded.left || undefined} data-lead={lead === 'card' || undefined} data-quiet={lead === 'pop' || undefined}>
            <div className={styles.fill} data-fit>
              {view === 'stops' ? <><div className={styles.chapter}><b>{layout.chapter}</b>{stopsButton}</div>{stops}</> : (
                <>
                  {!folded.left && <div className={styles.chapter}><b>{layout.chapter}</b>{stopsButton}</div>}
                  {/* By hand the card asks what to find out, and the pop-up alone says what to do. */}
                  {kind === 'do' ? <h1 className={styles.ask}>{layout.aim ?? layout.question}</h1> : <><h1 className={styles.about}>{layout.question}</h1><Steps layout={layout} /></>}
                  {(kind !== 'do' || !folded.left || again) && <p className={styles.now} aria-live="polite" data-testid={ACCEPTANCE_HOOKS.stageCue}>{kind === 'do' && layout.settled ? layout.question : layout.instruction}</p>}
                  <Beats layout={layout} />
                  {acts && <Choices layout={layout} onChoice={props.onChoice} noted={hasRecord(layout)} />}
                  {says ?? ((host.said && (kind !== 'do' || layout.settled)) || !folded.left ? <Host layout={layout} /> : null)}
                </>
              )}
            </div>
            <Nav {...props} lead={lead} />
            {!folded.left && tools}
            <div className={styles.foot}>
              {folded.left && <button type="button" onClick={repeat} data-testid={ACCEPTANCE_HOOKS.narrationReplay}>Repeat</button>}
              {folded.left && props.onEnterVr && <button type="button" onClick={props.onEnterVr}>Enter VR</button>}
              <button type="button" aria-expanded={!folded.left} onClick={() => { setView('lesson'); setFolded({ ...folded, left: !folded.left }); }}>{folded.left ? 'Show more' : 'Show less'}</button>
            </div>
          </aside>
          {hasRecord(layout) && (
            <aside className={`${styles.glass} ${styles.card} ${styles.right}`} aria-label="Look back" data-panel data-quiet>
              {(layout.meter || !folded.right) && <div className={styles.fill} data-fit><Meter layout={layout} />{!folded.right && <><Notes layout={layout} titled /><Markers markers={layout.markers} titled /></>}</div>}
              {(latest.length > 0 || layout.markers.length > 0) && (
                <button type="button" className={styles.fold} aria-expanded={!folded.right} data-spot={folded.right ? 'notes' : undefined} onClick={() => setFolded({ ...folded, right: !folded.right })}>
                  {!folded.right ? 'Fold' : latest.length > 0 ? `My notes (${latest.length} of ${layout.notes!.rows.length})` : 'Show more'}
                </button>
              )}
            </aside>
          )}
        </>
      )}
      {frame && cards && !guided && (
        <>
          <aside className={`${styles.glass} ${styles.card} ${styles.left}`} aria-label="What to do" data-panel data-folded={folded.left || undefined}>
            <div className={styles.fill} data-fit>
              {view === 'stops' ? <><div className={styles.chapter}><b>{layout.chapter}</b>{stopsButton}</div>{stops}</> : (
                <>
                  {!folded.left && <div className={styles.chapter}><b>{layout.chapter}</b>{stopsButton}</div>}
                  {(!folded.left || layout.phase <= 1) && <h1 className={styles.ask}>{layout.question}</h1>}
                  <Steps layout={layout} />
                  <p className={styles.now} aria-live="polite" data-testid={ACCEPTANCE_HOOKS.stageCue}>{layout.instruction}</p>
                  {says ?? <Host layout={layout} />}
                </>
              )}
            </div>
            {!folded.left && tools}
            {folded.left && props.onEnterVr && <button type="button" className={styles.fold} onClick={props.onEnterVr}>Enter VR</button>}
            <button type="button" className={styles.fold} aria-expanded={!folded.left} onClick={() => { setView('lesson'); setFolded({ ...folded, left: !folded.left }); }}>{folded.left ? 'Show more' : 'Fold'}</button>
          </aside>
          <aside className={`${styles.glass} ${styles.card} ${styles.right}`} aria-label="Your turn" data-panel data-folded={folded.right || undefined}>
            <div className={styles.fill} data-fit>
              <Meter layout={layout} />
              <h2 className={styles.turn}>{layout.turn}</h2>
              <Beats layout={layout} />
              {acts && <Choices layout={layout} onChoice={props.onChoice} noted={!folded.right} />}
              {!folded.right && <Notes layout={layout} titled />}
              {!folded.right && <Markers markers={layout.markers} titled />}
            </div>
            <Nav {...props} />
            <button type="button" className={styles.fold} aria-expanded={!folded.right} data-spot={folded.right ? 'notes' : undefined} onClick={() => setFolded({ ...folded, right: !folded.right })}>
              {!folded.right ? 'Fold' : latest.length > 0 ? `My notes (${latest.length} of ${layout.notes!.rows.length})` : 'Show more'}
            </button>
          </aside>
        </>
      )}
      {/* One short pop-up is always there: what to do now, and how to go on. A guided lesson shows it only for work by hand. */}
      {frame && popShown(layout) && (note
        ? <button ref={noteRef} type="button" data-panel data-lead={lead === 'pop' || undefined} data-testid="lesson-note" className={`${styles.glass} ${styles.note}`}>{note}</button>
        : (
          <div key={`${layout.guide.now} ${calls}`} className={`${styles.glass} ${styles.note} ${styles.guide}`} data-panel data-lead={lead === 'pop' || undefined} data-quiet={lead === 'next' || undefined} data-testid="lesson-guide" role="status">
            <b>{layout.guide.now}</b>{layout.guide.how && <span>{layout.guide.how}</span>}
          </div>
        ))}
      {frame && !cards && (
        <section className={`${styles.glass} ${styles.bar}`} aria-label="Lesson" data-panel data-lead={lead === 'card' || undefined} data-quiet={lead === 'pop' || undefined} data-view={view} data-acts={numbers ? 'numbers' : acts && !tucked ? Math.min(2, layout.choices.length) : 0} data-many={layout.choices.length > 4 || undefined}>
          {view === 'lesson' ? (
            <>
              <div className={styles.head}>
                <Steps layout={layout} />
                <Meter layout={layout} />
                <button type="button" className={styles.chip} aria-expanded={false} onClick={() => setView('more')}>More</button>
              </div>
              <div className={styles.voice} data-fit aria-live="polite">
                {says ?? (host.said && !again ? replying && frame.kind === 'low' ? <p data-testid={ACCEPTANCE_HOOKS.feedback}>{shortly(host.words, 0)} {notesSaid(layout.notes!)}</p> : <Host layout={replying && frame.kind !== 'bar' ? { ...layout, host: { ...host, words: shortly(host.words, 0) } } : layout} /> : null)}
                {!alert && (!host.said || again || kind === 'done' || kind === 'end') && <p data-testid={ACCEPTANCE_HOOKS.stageCue}>{guided && kind === 'do' && !again ? layout.aim ?? layout.question : barWords(layout)}</p>}
                {/* A reply to a wrong answer sends the child back to the notes, so they stay in view. A small screen has room for the first sentence of it. */}
                {!alert && !again && replying && frame.kind !== 'low' && <p>{notesSaid(layout.notes!)}</p>}
              </div>
              {acts && !tucked && <Choices layout={layout} onChoice={props.onChoice} />}
              {numbers && <Numbers notes={numbers} />}
              <Nav {...props} lead={lead} />
            </>
          ) : (
            <>
              <div className={styles.head}>
                {view === 'more' ? <h1 className={styles.ask}>{layout.question}</h1> : <Pager layout={layout} shown={stopShown ?? layout.stop} setShown={setStopShown} />}
                <button type="button" className={styles.chip} aria-expanded onClick={() => setView(view === 'stops' ? 'more' : 'lesson')}>{view === 'stops' ? 'Back' : 'Close'}</button>
              </div>
              {view === 'stops' ? <div className={styles.found} data-fit><Findings layout={layout} shown={stopShown ?? layout.stop} /></div> : (
                <>
                  <div className={styles.extra} data-fit><Notes layout={layout} /><Markers markers={layout.markers} /></div>
                  <div className={styles.toolrow}>
                    {stopsButton}
                    {frame.kind === 'phone' && layout.back && !asking && <button type="button" className={styles.link} onClick={props.onBack}>Go back</button>}
                    {tucked && !asking && layout.choices.map(({ id, label }) => <button key={id} type="button" className={styles.link} onClick={() => props.onChoice(id)}>{label}</button>)}
                    {tools}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

const Tick = () => <svg className={styles.mark} viewBox="0 0 14 14" role="img" aria-label="done"><path d="M2 7.5 5.6 11 12 3.4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Cross = () => <svg className={styles.mark} viewBox="0 0 14 14" role="img" aria-label="not right"><path d="m3 3 8 8m0-8-8 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>;

function Meter({ layout: { meter } }: { layout: LessonLayout }) {
  if (!meter) return null;
  const { label, value, parts, detail } = meter;
  return (
    <div className={styles.meter} data-testid="lesson-meter">
      <span>{label}</span><b>{value}</b>
      <i role="img" aria-label={parts.map(({ name, share }) => `${name ?? label}: ${Math.round(share * 100)}%`).join(', ')}>{parts.map(({ share, colour }, i) => <i key={i} style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%`, background: colour }} />)}</i>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function Steps({ layout: { phases, phase, unit } }: { layout: LessonLayout }) {
  if (phases.length === 0) return null;
  return (
    <ol className={styles.steps} style={{ '--parts': phases.length } as CSSProperties} aria-label={`The parts of this ${unitOf({ unit }).toLowerCase()}`}>
      {phases.map((name, i) => <li key={i} data-s={i < phase ? 'done' : i === phase ? 'now' : 'next'} aria-current={i === phase ? 'step' : undefined}><i role="img" aria-label={`${name}${i < phase ? ', done' : ''}`} /></li>)}
      <li className={styles.name}>{phases[phase] ? `${phase + 1}. ${phases[phase]}` : 'Finished'}</li>
    </ol>
  );
}

function Host({ layout: { host } }: { layout: LessonLayout }) {
  return (
    <div className={styles.host} data-tone={host.tone} data-spot="host">
      <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="22" r="16" fill="#ffc300" /><path d="M6 15a16 16 0 0 1 28 0z" fill="#7a2cff" /><ellipse cx="20" cy="23" rx="13" ry="9" fill="#160a33" /><ellipse cx="15" cy="22" rx="3" ry="4" fill="#fff" /><ellipse cx="25" cy="22" rx="3" ry="4" fill="#fff" /><path d="M16 28q4 3 8 0" fill="none" stroke="#ffc300" strokeWidth="1.6" strokeLinecap="round" /><path d="M20 6V3" stroke="#22357a" strokeWidth="2" /><circle cx="20" cy="3" r="2.4" fill="#ff2e93" /></svg>
      <p aria-live="polite" data-testid={ACCEPTANCE_HOOKS.feedback}>{host.tone === 'bad' && <Cross />}{host.words}</p>
    </div>
  );
}

function Beats({ layout: { beat } }: { layout: LessonLayout }) {
  if (!beat) return null;
  return <div className={styles.beats} role="img" aria-label={`Part ${beat.now + 1} of ${beat.of}`}>{Array.from({ length: beat.of }, (_, i) => <i key={i} data-on={i <= beat.now || undefined} />)}</div>;
}

/** `noted` when My notes is in view beside the buttons and already says what each one did. */
function Choices({ layout: { choices, pad, turn, kind, settled }, onChoice, noted = false }: { layout: LessonLayout; onChoice(id: string): void; noted?: boolean }) {
  if (choices.length === 0) return null;
  return (
    <div className={styles.acts} data-pad={pad || undefined} data-call={(kind === 'choice' && !settled) || undefined} role="group" aria-label={turn}>
      {choices.map((choice: LessonChoice) => (
        <button key={choice.id} type="button" data-state={choice.state} disabled={choice.disabled} aria-label={choice.short ? choice.label : undefined} aria-pressed={choice.state ? true : undefined} onClick={() => onChoice(choice.id)}>
          {choice.fill !== undefined && <i className={styles.level} style={{ width: `${Math.min(1, Math.max(0, choice.fill)) * 100}%` }} />}
          <span>{choice.short ?? choice.label}{choice.note && !noted && <small>{choice.note}</small>}</span>
          {choice.state === 'bad' ? <Cross /> : choice.state === 'good' || choice.state === 'done' ? <Tick /> : null}
        </button>
      ))}
    </div>
  );
}

function Notes({ layout: { notes }, titled = false }: { layout: LessonLayout; titled?: boolean }) {
  if (!notes) return titled ? null : <p className={styles.quiet}>Your notes will show here.</p>;
  const { columns, rows } = notes;
  return (
    <section className={styles.notes} data-spot="notes" aria-label="My notes" data-testid="my-notes">
      {titled && <h3>My notes</h3>}
      <table data-columns={columns ? true : undefined}>
        {columns && <thead><tr><td />{columns.map(({ name, colour }) => <th key={name} scope="col"><i style={{ background: colour }} />{name}</th>)}</tr></thead>}
        <tbody>
          {rows.map(({ label, values, detail }) => (
              <tr key={label} data-empty={values.length === 0 || undefined}>
                <th scope="row">{label}</th>
                {values.length === 0 ? <td colSpan={columns?.length}>Not yet</td> : values.map((value, i) => <td key={i} data-name={columns?.[i]?.name.toLowerCase()}>{value}</td>)}
                {detail && <td className={styles.detail}>{detail}</td>}
              </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The numbers alone, one line for each try, in the place of the finished buttons. */
function Numbers({ notes: { columns = [], rows } }: { notes: LessonNotes }) {
  return (
    <ul className={styles.numbers} aria-label="My notes">
      {rows.filter(({ values }) => values.length > 0).map(({ label, values }) => (
        <li key={label}><span>{label}</span>{values.map((value, i) => <b key={i}><i style={{ background: columns[i]!.colour }} />{columns[i]!.name} {value}</b>)}</li>
      ))}
    </ul>
  );
}

const SHAPES: Record<LessonMarker['shape'], (colour: string) => ReactNode> = {
  arrow: colour => <path d="M11 1v12M5.5 8.5 11 15l5.5-6.5" fill="none" stroke={colour} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />,
  ring: colour => <circle cx="11" cy="10" r="7" fill="none" stroke={colour} strokeWidth="3" />,
  ray: colour => <><path d="M1 10h20" stroke={colour} strokeWidth="6" /><path d="M1 10h20" stroke="#fff4d6" strokeWidth="2.5" /></>,
};
function Markers({ markers, titled = false }: { markers: readonly LessonMarker[]; titled?: boolean }) {
  if (markers.length === 0) return null;
  return (
    <section className={styles.key} aria-label="In the scene">
      {titled && <h3>In the scene</h3>}
      <ul>{markers.map(({ shape, colour, label }) => <li key={label}><svg viewBox="0 0 22 20" aria-hidden="true">{SHAPES[shape](colour)}</svg>{label}</li>)}</ul>
    </section>
  );
}

/** `lead` in a guided lesson, where the button glows only while it is the one thing to do. */
function Nav({ layout: { back, next }, onBack, onNext, onHelp, lead = null }: LessonGlassProps & { lead?: Lead | null }) {
  return (
    <div className={styles.nav}>
      <button type="button" disabled={!back} onClick={onBack}>Back</button>
      {next && <button type="button" className={next.help ? styles.help : styles.go} disabled={!next.on} data-call={(lead === null && next.on) || undefined} data-lead={lead === 'next' || undefined} onClick={next.help ? onHelp : onNext}>
        {next.label}{lead === 'next' && <svg viewBox="0 0 16 14" aria-hidden="true"><path d="M1 7h12M8 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </button>}
    </div>
  );
}

function Tools({ repeat, sound, onRestart, confirmRestart, onEnterVr, asking, setAsking }: LessonGlassProps & { repeat(): void; asking: boolean; setAsking(on: boolean): void }) {
  const { muted, volume } = useLessonAudioSettings();
  const silent = muted || volume === 0;
  if (asking) {
    return (
      <div className={styles.tools} data-asking role="group" aria-label={confirmRestart}>
        <span>{confirmRestart}</span>
        <button type="button" className={styles.danger} onClick={() => { setAsking(false); onRestart?.(); }}>Yes, start again</button>
        <button type="button" onClick={() => setAsking(false)}>Cancel</button>
      </div>
    );
  }
  return (
    <div className={styles.tools}>
      <button type="button" onClick={repeat} data-testid={ACCEPTANCE_HOOKS.narrationReplay}>Repeat</button>
      {sound && <button type="button" aria-pressed={!silent} onClick={() => setLessonAudioSettings(silent ? { muted: false, volume: volume === 0 ? 0.8 : volume } : { muted: true })}>{silent ? 'Sound off' : 'Sound on'}</button>}
      {onRestart && <button type="button" data-testid={ACCEPTANCE_HOOKS.restart} onClick={confirmRestart ? () => setAsking(true) : onRestart}>Restart</button>}
      {onEnterVr && <button type="button" onClick={onEnterVr}>Enter VR</button>}
    </div>
  );
}

/** All the stops, and what was found at each. It takes the place of the lesson words, so nothing grows over the scene. */
function Stops({ layout, shown, setShown }: { layout: LessonLayout; shown: number | null; setShown(stop: number | null): void }) {
  if (shown !== null) {
    return (
      <>
        <h3 className={styles.turn}>{shown + 1}. {layout.stops[shown]!.title}</h3>
        <Findings layout={layout} shown={shown} />
        <button type="button" className={styles.chip} onClick={() => setShown(null)}>All {unitOf(layout).toLowerCase()}s</button>
      </>
    );
  }
  return (
    <ol className={styles.stops}>
      {layout.stops.map(({ title, found }, i) => (
        <li key={title}><button type="button" aria-current={i === layout.stop ? 'step' : undefined} disabled={found.length === 0} onClick={() => setShown(i)}><span>{i + 1}. {title}</span>{found.length > 0 && <Tick />}</button></li>
      ))}
    </ol>
  );
}
function Findings({ layout: { stops, unit }, shown }: { layout: LessonLayout; shown: number }) {
  const { found } = stops[shown]!;
  return (
    <section className={styles.findings} aria-label={`What I found out at ${unitOf({ unit }).toLowerCase()} ${shown + 1}`}>
      {found.length > 0 ? <ul>{found.map(words => <li key={words}>{words}</li>)}</ul> : <p className={styles.quiet}>Nothing here yet.</p>}
    </section>
  );
}
/** Turns through the stops on the bar, where a list has no room. */
function Pager({ layout: { stops, unit }, shown, setShown }: { layout: LessonLayout; shown: number; setShown(stop: number): void }) {
  return (
    <div className={styles.pager}>
      <button type="button" className={styles.chip} aria-label={`${unitOf({ unit })} before`} disabled={shown === 0} onClick={() => setShown(shown - 1)}>◀</button>
      <h3>{shown + 1}. {stops[shown]!.title}</h3>
      <button type="button" className={styles.chip} aria-label={`${unitOf({ unit })} after`} disabled={shown === stops.length - 1} onClick={() => setShown(shown + 1)}>▶</button>
    </div>
  );
}

/** Words grow and shrink with each step, but nothing may scroll or be cut off: set a little smaller until all of it fits. */
function useSnugFit(root: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const fit = () => {
      for (const box of root.current?.querySelectorAll<HTMLElement>('[data-fit]') ?? []) {
        for (let level = 0; level <= 4; level += 1) {
          box.dataset.fit = String(level);
          if (box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1) break;
        }
      }
    };
    fit();
    let on = true;
    void document.fonts?.ready.then(() => { if (on) fit(); });
    return () => { on = false; };
  });
}

/** What leads in a guided lesson, or null. A reason leads until there was time to read it; then the button to go on does. */
function useLead(layout: LessonLayout): Lead | null {
  const words = `${layout.step} ${layout.instruction}`;
  const [readWords, setRead] = useState('');
  const reading = layout.guided === true && layout.kind === 'watch';
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => setRead(words), readingMs(words));
    return () => clearTimeout(timer);
  }, [reading, words]);
  return layout.guided ? leadOf(layout, readWords === words) : null;
}
/** Which of two equal animations runs. A change starts the beat again: after a while with nothing pressed. */
function usePulse(lead: Lead | null, what: string): 'a' | 'b' {
  const [odd, setOdd] = useState(false);
  useEffect(() => {
    if (!lead) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = (seconds: number) => { clearTimeout(timer); timer = setTimeout(() => { setOdd(now => !now); wait(GLOW.idle + GLOW.beat * GLOW.beats); }, seconds * 1000); };
    const acted = () => wait(GLOW.idle);
    acted();
    for (const event of ['pointerdown', 'pointerup', 'keydown', 'wheel']) window.addEventListener(event, acted, { passive: true });
    return () => { clearTimeout(timer); for (const event of ['pointerdown', 'pointerup', 'keydown', 'wheel']) window.removeEventListener(event, acted); };
  }, [lead, what]);
  return odd ? 'b' : 'a';
}

/** One short note at a time over the top of the scene. It stays long enough to read, then goes home to its card. */
function usePop(root: RefObject<HTMLDivElement | null>, cards: boolean, guided = false) {
  const [note, setNote] = useState<string | null>(null);
  const noteRef = useRef<HTMLButtonElement>(null);
  const target = useRef<Spot>('host');
  const [turn, setTurn] = useState(0);
  const show = useCallback((words: string, to: Spot) => { target.current = to; setNote(words); setTurn(count => count + 1); }, []);
  useEffect(() => {
    if (note === null) return;
    const home = root.current?.querySelector<HTMLElement>(`[data-spot="${target.current}"]`);
    const land = () => {
      setNote(null);
      if (!cards || guided) return; // on the bar everything is in one place already, and in a guided lesson only one thing glows
      home?.animate([{ boxShadow: '0 0 0 3px #ffc300' }, { boxShadow: '0 0 0 3px #ffc300', offset: 0.45 }, { boxShadow: '0 0 0 3px transparent' }], 1100);
    };
    const button = noteRef.current;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Nowhere else says this in a guided lesson, so it stays long enough to read, and slow readers get longer.
    const reading = guided ? 2000 + note.length * 42 : 1500 + note.length * 28;
    if (guided && cards && button && still) { const timer = setTimeout(land, reading); return () => clearTimeout(timer); }
    if (!cards || !button || still) { land(); return; }
    button.getAnimations().forEach(one => one.cancel());
    button.animate([{ opacity: 0, transform: 'translate(-50%, -14px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 220, easing: 'ease-out' });
    let gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      const [a, b] = [button.getBoundingClientRect(), home?.getBoundingClientRect()];
      if (!b) { setNote(null); return; }
      const by = [b.left + b.width / 2 - a.left - a.width / 2, b.top + b.height / 2 - a.top - a.height / 2];
      const fly = button.animate([
        { transform: 'translate(-50%, 0)', opacity: 1 }, { opacity: 1, offset: 0.7 },
        { transform: `translate(calc(-50% + ${by[0]}px), ${by[1]}px) scale(.5)`, opacity: 0 },
      ], { duration: 480, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
      fly.onfinish = land;
    };
    const timer = setTimeout(leave, reading);
    button.addEventListener('click', leave);
    return () => { gone = true; clearTimeout(timer); button.removeEventListener('click', leave); };
  }, [note, turn, cards, guided, root]);
  const clear = useCallback(() => setNote(null), []);
  return { note: cards ? note : null, noteRef, show, clear };
}
