import {
  QUIZ,
  SAFETY_SCENARIOS,
  USES,
  USE_PURPOSES,
  ZONES,
  combustionCanContinue,
  type CombustionAction,
  type CombustionState,
  type Zone,
} from './combustionLabLesson';
import { REMOVE_DISTANCE, targetsFor, type CombustionTargetId } from './combustionLabScene';

/** Pure input rules shared by the viewer's pointer, controller, HUD and button paths. */

export interface Choice {
  label: string;
  action: CombustionAction;
}

/** Where a released token goes. A removal that already happened stands even if the grab was cancelled. */
export function tokenReleaseResult(distanceFromSlot: number, cancelled: boolean): 'slot' | 'tray' {
  void cancelled;
  return distanceFromSlot > REMOVE_DISTANCE ? 'tray' : 'slot';
}

/** The lesson action a scene target stands for, or null when it belongs to another station. */
export function actionForTarget(id: CombustionTargetId, state: CombustionState): CombustionAction | null {
  if (!targetsFor(state.scene).includes(id)) return null;
  const [kind, value] = id.split('-') as [string, string | undefined];
  switch (kind) {
    case 'intro': return { type: 'select-intro', target: value as 'wax' | 'air' | 'flame' };
    case 'token': return { type: 'remove-token', token: value as 'fuel' | 'oxygen' | 'heat' };
    case 'triangle': return { type: 'restore-tokens' };
    case 'zone': return { type: 'inspect-zone', zone: value as Zone };
    case 'display': return { type: 'choose-complete', display: value as 'blue' | 'yellow' };
    case 'products': return { type: 'reveal-products' };
    case 'use': return { type: 'select-use', use: value as (typeof USES)[number] };
    default: return null;
  }
}

const ZONE_LABELS: Record<Zone, string> = { inner: 'Inner zone', middle: 'Middle zone', outer: 'Outer zone' };

/** At most three answer choices (the VR HUD has three choice buttons). */
export function choicesFor(state: CombustionState): Choice[] {
  if (combustionCanContinue(state)) return [];
  switch (state.scene) {
    case 'zones': {
      const z = state.zones;
      if (!ZONES.every(zone => z.inspected.includes(zone))) return [];
      const question = !z.hottest ? 'hottest' : !z.luminous ? 'luminous' : null;
      return question
        ? ZONES.map(zone => ({ label: ZONE_LABELS[zone], action: { type: 'answer-zone', question, zone } }))
        : [];
    }
    case 'types':
      return state.types.chosen
        ? [{ label: 'Show what each flame makes', action: { type: 'reveal-products' } }]
        : [
            { label: 'Blue flame display', action: { type: 'choose-complete', display: 'blue' } },
            { label: 'Yellow flame display', action: { type: 'choose-complete', display: 'yellow' } },
          ];
    case 'uses': {
      const use = state.uses.last;
      if (!use || state.uses.matched.includes(use)) return [];
      const index = USES.indexOf(use);
      const options = [USES[index]!, USES[(index + 1) % USES.length]!, USES[(index + 2) % USES.length]!]
        .sort((a, b) => USES.indexOf(a) - USES.indexOf(b));
      return options.map(purpose => ({ label: USE_PURPOSES[purpose], action: { type: 'match-use', use, purpose } }));
    }
    case 'safety': {
      const scenario = SAFETY_SCENARIOS[state.safety.current]!;
      return scenario.options.map((label, option) => ({
        label,
        action: { type: 'safety-choice', scenario: state.safety.current, option },
      }));
    }
    case 'quiz':
      if (state.quiz.complete) return [];
      return QUIZ[state.quiz.current]!.options.map((label, option) => ({ label, action: { type: 'answer', option } }));
    default:
      return [];
  }
}

const TARGET_BUTTONS: Partial<Record<CombustionTargetId, string>> = {
  'intro-wax': 'Select the wax (fuel)',
  'intro-air': 'Select the air vents (oxygen)',
  'intro-flame': 'Select the flame (heat)',
  'token-fuel': 'Remove the fuel token',
  'token-oxygen': 'Remove the oxygen token',
  'token-heat': 'Remove the heat token',
  'triangle-reset': 'Put the tokens back',
  'zone-inner': 'Look at the inner zone',
  'zone-middle': 'Look at the middle zone',
  'zone-outer': 'Look at the outer zone',
  'use-cooking': 'Select the gas stove',
  'use-transport': 'Select the engine',
  'use-heating': 'Select the boiler',
  'use-electricity': 'Select the power station',
};

/** The tray button text for a scene target, if it has one. */
export function targetButtonLabel(id: CombustionTargetId): string | undefined {
  return TARGET_BUTTONS[id];
}

export interface TrayButton {
  label: string;
  /** 'show-me' plays showMeScript(state) step by step; everything else is dispatched directly. */
  action: CombustionAction | 'show-me';
}

/** Button fallbacks with the same lesson logic as pointing at things, plus Reset and Show me. */
export function trayButtonsFor(state: CombustionState): TrayButton[] {
  const buttons: TrayButton[] = [];
  for (const id of targetsFor(state.scene)) {
    const label = TARGET_BUTTONS[id];
    const action = actionForTarget(id, state);
    if (label && action) buttons.push({ label, action });
  }
  if (state.scene !== 'quiz') {
    buttons.push({ label: 'Reset', action: { type: 'reset-scene' } });
    buttons.push({ label: 'Show me', action: 'show-me' });
  }
  return buttons;
}

/**
 * The VR HUD has three choice buttons and no Reset / Show me controls of its own: it shows the answer
 * choices when one is pending, otherwise Show me and Reset (nothing once the scene is complete).
 */
export function hudChoicesFor(state: CombustionState): TrayButton[] {
  if (state.scene === 'quiz' || combustionCanContinue(state)) return choicesFor(state);
  const answers: TrayButton[] = choicesFor(state);
  if (answers.length === 0) {
    return [
      { label: 'Show me', action: 'show-me' },
      { label: 'Reset', action: { type: 'reset-scene' } },
    ];
  }
  if (answers.length < 3) return [...answers, { label: 'Show me', action: 'show-me' }];
  // Three answers fill the HUD: after a wrong answer the last slot becomes Show me, so a stuck learner
  // can always see the safe choice demonstrated (the quiz has no Show me).
  return state.feedback ? [...answers.slice(0, 2), { label: 'Show me', action: 'show-me' }] : answers;
}

/**
 * The target the "click next" pulse points at. It guides discovery but never gives away an answer:
 * no pulse on the intro finds or on the two displays before the learner chooses.
 */
export function suggestedTarget(state: CombustionState): CombustionTargetId | undefined {
  switch (state.scene) {
    case 'triangle': {
      if (state.triangle.removed.length > 0) return 'triangle-reset';
      const token = (['fuel', 'oxygen', 'heat'] as const).find(t => !state.triangle.everRemoved.includes(t));
      return token && !combustionCanContinue(state) ? `token-${token}` : undefined;
    }
    case 'zones':
      return ZONES.map(zone => `zone-${zone}` as const).find(id => !state.zones.inspected.includes(id.slice(5) as Zone));
    case 'types':
      return state.types.chosen && !state.types.revealed ? 'products' : undefined;
    case 'uses':
      return USES.map(use => `use-${use}` as const).find(id => !state.uses.selected.includes(id.slice(4) as (typeof USES)[number]));
    default:
      return undefined;
  }
}

/** A controller squeeze starts a grab only when no hand is already holding a token. */
export function startsGrab(holding: object | null): boolean {
  return holding === null;
}

/** Only the hand that holds the token can let it go. */
export function endsGrab(holding: object | null, releasing: object): boolean {
  return holding !== null && holding === releasing;
}
