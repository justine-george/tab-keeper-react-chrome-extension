import { criticalSpring } from './spring';

/**
 * The app's shared scales (KAN-205).
 *
 * Every size, radius, height and duration in the popup comes from here. The
 * audit that produced these counted, from source: 15 distinct font sizes, 9
 * heights, 6 corner radii, 25 padding pairs and 3 transition durations, with
 * neighbouring areas using different values for the same job.
 *
 * Each scale below is enforced by `scaleConformance.test.ts`, which scans the
 * components for values that are not in these sets. That test is the point of
 * this file: a constant nobody is obliged to use becomes one more value in the
 * pile.
 *
 * THE EXPORT PAGE IS EXCLUDED, deliberately and for now. It is the only surface
 * mixing px and rem, it owns four of the six radii and all three font weights,
 * and it is frozen while its output is being relied on. When it is opened up,
 * the same scales apply and the conformance test's exclusion comes off.
 */

/**
 * Type scale, in rem. Five steps.
 *
 * Derived from what was already there rather than imposed: 0.9rem was the single
 * most-used size in the app, so it anchors BODY and the rest are spaced around
 * it. Anything that was within a step's reach snapped to it; the handful that
 * were not were judged per call site.
 */
export const TYPE = {
  /** Counts, timestamps, tag text. */
  META: '0.7rem',
  /** Secondary lines under a title. */
  SECONDARY: '0.8rem',
  /** Default. Rows, buttons, menu items, toasts. */
  BODY: '0.9rem',
  /** A section heading inside a pane. */
  SECTION: '1.1rem',
  /** The title of a pane. */
  TITLE: '1.25rem',
} as const;

/**
 * Corner radius (KAN-721, the approved C2 mocks). One step per job, and each
 * step names everything it covers: two names for one number is the drift this
 * file exists to stop (see the duplicate check in scaleConformance.test.ts).
 *
 * The steps nest by arithmetic, pinned by radiusScale.test.ts: a child flush
 * in a corner takes its parent's radius less the gap between them, so the two
 * curves run parallel instead of pinching.
 */
export const RADIUS = {
  SQUARE: '0px',
  /** Avatars, swatches, dots. Not a corner. */
  CIRCLE: '50%',
  /** Fully round ends: the resize handle (KAN-747), the row tag (KAN-720). */
  PILL: '999px',
  /**
   * Any box bordered on all four sides (lists, cards, headers, drop boxes),
   * and the floating ones: menus, the colour picker, toasts, drag cards. Also the tour's
   * ring, which sits 4px outside a CONTROL.
   */
  PANEL: '12px',
  /** Something painted flush in a PANEL's corner, inside its 1px border. */
  PANEL_INNER: '11px',
  /**
   * Buttons, inputs, icon-button fills, tooltips, and
   * whatever sits 4px inside a PANEL: menu items, row highlights,
   * drag slots, the group colour strip.
   */
  CONTROL: '8px',
  /** The SlidingPair track (KAN-908): rounder than a CONTROL. */
  SWITCH: '10px',
  /** The SlidingPair knob and cells: 3px inside the track (1px border + 2px padding). */
  SWITCH_KNOB: '7px',
  /** Every <dialog> and the tour's coach card; the default view switch's frame (KAN-1082). */
  DIALOG: '16px',
  /** KAN-1082. The default view switch's knob: 3px inside its DIALOG frame (1px border + 2px gap). */
  PICTURE_SWITCH_KNOB: '13px',
  /** Small marks: keycaps, the search hint, the theme check. */
  MARK: '4px',
} as const;

/**
 * KAN-693. A corner that rounds is a squircle, not an arc: set beside its
 * border-radius. The row tag (ROW_TAG) and the small marks keep round. A
 * circle is a shape, not a corner, and keeps round too.
 */
export const CORNER_SHAPE = 'squircle';

/**
 * The row tag: a window or group row's count, and "This window" (KAN-720).
 * The one non-squircle round corner, so it is named here, not at the call site.
 */
export const ROW_TAG = {
  CORNER_SHAPE: 'round',
  PADDING: '2px 8px',
} as const;

/**
 * Control heights, built on the 32px row the lists already use.
 *
 * Multiples of that row, so controls line up with the rows beside them instead
 * of nearly doing so: buttons and inputs came down from 3.5rem (56px), which was
 * not a multiple of anything.
 *
 * There is no HEADER level. There was one, at 64px, and it wrapped 32px of
 * content in 16px of padding above and below -- half the box empty vertically,
 * against content sitting flush to the horizontal edges, which is what made the
 * header read as floating in the middle of itself. At the 48px that fixes it,
 * a header is the same height as any other control, and two names for one
 * number is exactly the drift this file exists to stop.
 */
export const CONTROL = {
  /** Rows, icon buttons, tags. */
  ROW: '32px',
  /** Buttons, text inputs, pane headers. */
  DEFAULT: '48px',
} as const;

/**
 * Icon sizes. Two main levels, because the app genuinely uses two, and steps
 * between them for glyphs that read wrong at either (KAN-340, KAN-437).
 *
 * Collapsing these to one was tried and reverted: every icon at DEFAULT made
 * the save pair and the "add current window" control heavier than the jobs they
 * do, and the point of the audit was to remove sizes nobody chose -- not to
 * remove a distinction someone did.
 *
 * What the audit did settle is that there were THREE values doing these two
 * jobs (1.3rem, 1.5rem and a 28px one-off), which is how the toolbar came to
 * read as undersized next to its neighbour. Two named levels, and a third is a
 * line in this file when something needs it -- not an override at a call site.
 *
 * MEDIUM is that line, for the gear: the heaviest ink in the home header's
 * row of DEFAULT icons, it looked too big at DEFAULT and too small at SMALL
 * beside the 22.5px-wide cloud. At MEDIUM its ink sits between Undo (16.5px)
 * and Search (18.5px). Measured with the bundled font; Justine picked it from
 * a side-by-side mock (KAN-340). open_in_full drew at MEDIUM too until KAN-437
 * moved it, with Open compact view, to MEDIUM_SMALL.
 */
/**
 * The weights besides the body's 400, each carrying a state, not emphasis;
 * see scaleConformance.test.ts.
 */
export const WEIGHT = {
  // KAN-567, his pick B: Open now's active tab shows "on screen" by its title
  // alone, so it never competes with a group's colour strip and hover stays
  // the row's only fill.
  ACTIVE_ROW: 600,
  // KAN-635: the chosen Default save tile's word, beside its ring.
  CHOSEN: 600,
} as const;

export const ICON = {
  /** A row's marks, not controls: pin, split, sound, in both panes (KAN-458, KAN-566). */
  MARK: '1rem',
  /** The About nameplate's mark, beside the name and version (KAN-521). */
  NAMEPLATE: '2.5rem',
  /** Body-text size, for a control on a drawing: the welcome's Play again (KAN-464). */
  XSMALL: '1rem',
  /** Secondary or inline actions, subordinate to the control they sit in. */
  SMALL: '1.25rem',
  /**
   * ⤢ and Open compact view. At 22px ⤢'s ink is 16.5px to the gear's 18.5px
   * (KAN-437 size mock), yet its arrows reach the box corners, so it reads
   * big. Justine picked B, 21px.
   */
  MEDIUM_SMALL: '1.3125rem',
  /**
   * A glyph among DEFAULT neighbours whose ink reads too big at DEFAULT and
   * too small at SMALL. Drawn in a DEFAULT box (Icon's `boxSizedFor`).
   */
  MEDIUM: '1.375rem',
  /** The default. Toolbar, row actions, menu items. */
  DEFAULT: '1.5rem',
} as const;

/**
 * Transition durations. Two, named for what they animate.
 *
 * The three values in use were doing two jobs: 0.1s and 0.2s were colour fades,
 * 0.18s was the drag's rows stepping aside. Naming them by the job is what stops
 * a fourth appearing next to them.
 */
export const DURATION = {
  /** Colour, opacity, fills -- anything that does not move. */
  COLOR: '120ms',
  /** Anything that changes position or size. */
  MOVE: '200ms',
  /**
   * A decorative turn you are meant to watch settle, with an overshoot: the
   * Settings gear's hover (KAN-344). Long enough for the overshoot to read;
   * only for motion nobody waits on. Its way back uses MOVE.
   */
  FLOURISH: '520ms',
  /**
   * A wait before something shows on hover, so a pointer only passing
   * through shows nothing: a resize grip's line (KAN-791).
   */
  HOVER_INTENT: '300ms',
  /**
   * A pane folding or unfolding across the tab view (KAN-810). Longer than
   * MOVE: whole panes travel up to ~470px, and big moves get more time.
   */
  FOLD: '280ms',
  /**
   * Inside a fold, one picture handing over to another: a pane fading out at
   * the window's edge, the rail fading in where it lives (KAN-810).
   */
  HANDOFF: '50ms',
  /** The rail's drawer sliding in from the window's edge (KAN-810). */
  DRAWER_IN: '240ms',
  /** ...and out: faster, since the user has already moved on (KAN-810). */
  DRAWER_OUT: '170ms',
  /** The first save's floppy disks, out from the save button and gone (KAN-875). */
  FIRST_SAVE_POP: '900ms',
  /** ...fading over its last part (KAN-875). */
  FIRST_SAVE_POP_FADE: '550ms',
} as const;

/**
 * Easing curves. The built-in CSS keywords are too weak for UI motion.
 */
export const EASE = {
  /** A strong ease-out: fast start, long settle. */
  OUT: 'cubic-bezier(0.23, 1, 0.32, 1)',
  /** Ease-out with an overshoot past the target (easings.net easeOutBack). */
  OUT_BACK: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  /**
   * Speeds up, then brakes (easings.net easeInOutCubic): for something already
   * on screen moving to a new place, like the fold-all chevrons (KAN-756).
   */
  IN_OUT: 'cubic-bezier(0.65, 0, 0.35, 1)',
  /**
   * Slow start, fast finish: only as the exit half of a pair, for something
   * leaving that the user is already done with (the drawer's close, KAN-810).
   */
  IN: 'cubic-bezier(0.4, 0, 1, 1)',
} as const;

/** Springs: a linear() easing and the time it runs to settle. */
export const SPRING = {
  /** A list's height closing once nothing in it can be seen: no bounce (KAN-1107). */
  CLOSE: criticalSpring(360),
} as const;

/**
 * The four confirm dialogs (CloudConsentModal, FocusConfirmModal,
 * DeleteCloudDataModal, LoadBackupModal) each set their `<dialog>` to
 * `width: 78%` (KAN-301). In the 790px popup that is 616.2px, chosen for
 * that surface; in the 1280-1920px tab view (KAN-279) the same 78% grows
 * past what a confirm dialog needs to read comfortably (998px @1280,
 * 1498px @1920). Capping at the popup's own width keeps every dialog the
 * size it was designed at, wherever it opens, without four independent
 * copies of the literal drifting apart.
 */
export const DIALOG = {
  WIDTH: 'min(78%, 616px)',
} as const;
