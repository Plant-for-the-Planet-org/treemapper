import { useEffect, useSyncExternalStore } from 'react'

/**
 * The state behind the "Show me how" walkthroughs.
 *
 * A walkthrough is a card that floats over the app and says what to do on the
 * screen the user is on. It never blocks a touch and never drives the app: the
 * user does the real thing, and the card follows.
 *
 * **The step on show is derived, never counted.** It is recomputed from two
 * inputs every time either changes:
 *
 * - the focused route (`setGuideRoute`, fed by the NavigationContainer), and
 * - conditions the screens report: live *signals* ("a pin is on the map",
 *   "the add menu is open") and one-shot *events* ("the intervention was
 *   saved").
 *
 * The step shown is the first one in the guide's list that belongs to the
 * current screen, whose `showWhen` holds and whose `doneWhen` does not. So
 * pressing back, abandoning a flow halfway, or reaching a screen by another
 * path always lands on the right instruction, and the card cannot move on
 * while the screen stays where it is.
 *
 * **Stopping is total.** All walkthrough state lives here, in memory, and
 * `stopGuide` resets it. Screens hold no walkthrough state of their own, so
 * nothing can carry over into a later visit or a later walkthrough, and nothing
 * survives an app restart.
 */

export interface GuideStep {
  /** Stable id. An acknowledged step is remembered by it. */
  id: string
  /** Route names (the deepest focused route) this step is shown on. */
  screens: readonly string[]
  /** i18n key, without the `label.` prefix. */
  title: string
  /** i18n key, without the `label.` prefix. */
  body: string
  /** A `<GuideTarget>` id to ring while this step is shown. */
  target?: string
  /** Shown only while this condition holds. `!name` negates. */
  showWhen?: string
  /** Hidden once any of these conditions holds. `!name` negates. */
  doneWhen?: string | readonly string[]
  /**
   * An explain-only step, with nothing to do on screen. The card offers a
   * "Got it" button that marks it done. Action steps never get one: they are
   * done when the user does the thing.
   */
  acknowledge?: boolean
  /** The closing step. Its button reads "Finish" and ends the walkthrough. */
  finish?: boolean
  /** Which edge the card sits on. Pick the edge away from the target. */
  placement?: 'top' | 'bottom'
}

export interface GuideDefinition {
  id: string
  /** i18n key for the walkthrough's name, shown above each step. */
  name: string
  steps: readonly GuideStep[]
  /** Condition that completes the walkthrough and shows the done card. */
  finishWhen?: string
  /** i18n keys for the done card. */
  doneTitle: string
  doneBody: string
  /**
   * Screens the flow passes straight through (a screen that `replace`s itself
   * on mount). The card stays out of the way there instead of calling the
   * screen off the path.
   */
  quietScreens?: readonly string[]
}

export type GuideView =
  | { kind: 'idle' }
  | { kind: 'step'; step: GuideStep; index: number; total: number }
  /** A screen the walkthrough does not cover. */
  | { kind: 'away' }
  /** A pass-through screen, or a covered screen with nothing left to say. */
  | { kind: 'quiet' }
  | { kind: 'done' }

interface GuideState {
  guide: GuideDefinition | null
  route: string | null
  /** Live conditions owned by mounted components. Kept across walkthroughs. */
  signals: Readonly<Record<string, boolean>>
  /** One-shot conditions. Reset whenever a walkthrough starts or stops. */
  events: Readonly<Record<string, boolean>>
  finished: boolean
  collapsed: boolean
  view: GuideView
}

const IDLE: GuideView = { kind: 'idle' }
const AWAY: GuideView = { kind: 'away' }
const QUIET: GuideView = { kind: 'quiet' }
const DONE: GuideView = { kind: 'done' }

const ackEvent = (stepId: string) => `ack:${stepId}`

const holds = (condition: string, signals: GuideState['signals'], events: GuideState['events']) => {
  const negated = condition.startsWith('!')
  const name = negated ? condition.slice(1) : condition
  const value = Boolean(signals[name] || events[name])
  return negated ? !value : value
}

const resolve = (s: Omit<GuideState, 'view'>): GuideView => {
  const { guide, route, signals, events } = s
  if (!guide) {
    return IDLE
  }
  if (s.finished) {
    return DONE
  }
  if (!route) {
    return QUIET
  }
  if (guide.quietScreens?.includes(route)) {
    return QUIET
  }
  const isDone = (step: GuideStep) => {
    if (events[ackEvent(step.id)]) {
      return true
    }
    if (!step.doneWhen) {
      return false
    }
    const conditions = typeof step.doneWhen === 'string' ? [step.doneWhen] : step.doneWhen
    return conditions.some(c => holds(c, signals, events))
  }
  const covered = guide.steps.some(step => step.screens.includes(route))
  if (!covered) {
    return AWAY
  }
  const index = guide.steps.findIndex(
    step =>
      step.screens.includes(route) &&
      (!step.showWhen || holds(step.showWhen, signals, events)) &&
      !isDone(step),
  )
  if (index < 0) {
    return QUIET
  }
  return { kind: 'step', step: guide.steps[index], index, total: guide.steps.length }
}

let state: GuideState = {
  guide: null,
  route: null,
  signals: {},
  events: {},
  finished: false,
  collapsed: false,
  view: IDLE,
}

const listeners = new Set<() => void>()

const update = (patch: Partial<Omit<GuideState, 'view'>>) => {
  const next = { ...state, ...patch }
  // Finishing is sticky: the done card stays up until it is closed, even if
  // the condition that finished it stops holding (a screen unmounting).
  if (next.guide && !next.finished && next.guide.finishWhen) {
    next.finished = holds(next.guide.finishWhen, next.signals, next.events)
  }
  const view = resolve(next)
  // Keep the same view object while nothing about it changed, so subscribers
  // that select it do not re-render on unrelated updates.
  const prev = state.view
  const same =
    prev.kind === view.kind &&
    (view.kind !== 'step' ||
      (prev.kind === 'step' && prev.step === view.step && prev.total === view.total))
  state = { ...next, view: same ? prev : view }
  listeners.forEach(listener => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Starts a walkthrough, replacing any that is running. */
export const startGuide = (guide: GuideDefinition) => {
  update({ guide, events: {}, finished: false, collapsed: false })
}

/** Ends the walkthrough and forgets everything it recorded. */
export const stopGuide = () => {
  update({ guide: null, events: {}, finished: false, collapsed: false })
}

export const setGuideCollapsed = (collapsed: boolean) => {
  update({ collapsed })
}

/** Called by the NavigationContainer on every navigation state change. */
export const setGuideRoute = (route: string | null) => {
  if (route !== state.route) {
    update({ route })
  }
}

/**
 * Records that something happened, for a step or a finish condition to react
 * to. Ignored when no walkthrough is running, so screens call it
 * unconditionally.
 */
export const guideEvent = (name: string) => {
  if (!state.guide || state.events[name]) {
    return
  }
  update({ events: { ...state.events, [name]: true } })
}

/** The "Got it" / "Finish" button on the card. */
export const acknowledgeGuideStep = () => {
  const { view } = state
  // An action step is only ever done by doing the action.
  if (view.kind !== 'step' || !(view.step.acknowledge || view.step.finish)) {
    return
  }
  if (view.step.finish) {
    update({ finished: true })
    return
  }
  guideEvent(ackEvent(view.step.id))
}

/**
 * Sets a live condition from code outside React. Components should use
 * `useGuideSignal`, which also clears the condition on unmount.
 */
export const setGuideSignal = (name: string, value: boolean) => {
  if (Boolean(state.signals[name]) === value) {
    return
  }
  update({ signals: { ...state.signals, [name]: value } })
}

/**
 * Reports a live condition for as long as the calling component is mounted,
 * and clears it on unmount. Always reported, tour or not, so a walkthrough
 * that starts later already knows (whether a project is chosen, say).
 *
 * One owner per signal name: two mounted components reporting the same name
 * would overwrite each other.
 */
export const useGuideSignal = (name: string, value: boolean) => {
  useEffect(() => {
    setGuideSignal(name, value)
  }, [name, value])
  useEffect(() => () => setGuideSignal(name, false), [name])
}

/**
 * Subscribes to one slice of the walkthrough state. The selector must return
 * a primitive or a part of the state as is, never a fresh object.
 */
export const useGuideState = <T>(selector: (s: GuideState) => T): T =>
  useSyncExternalStore(subscribe, () => selector(state))

export const isGuideRunning = () => state.guide !== null

/** What the card is showing right now, read outside React. */
export const getGuideView = (): GuideView => state.view
