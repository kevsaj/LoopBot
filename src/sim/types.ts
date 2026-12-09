// Core types for the LoopBot simulation. Pure data, no rendering.
// See the requirements doc: Command rules (CR-n) and Level file format (LV-n).

export type Facing = 'north' | 'east' | 'south' | 'west';

/** Tile types from CR-1. Colour tiles are plain floor tiles with a colour. */
/** 'ice' (Frostline): step onto it and LoopBot slides on until something stops it. */
/** 'thin' (Frostline): thin ice holds LoopBot once, and cracks into a gap when LoopBot steps off. */
/** 'vent' (Heatwave): a heat vent that blasts on a timer; LoopBot can't be on it when it fires (CR-VENT). */
/** 'spinner' (Twist): a turntable that turns LoopBot a quarter turn as it arrives (CR-SPIN). */
/** 'mosaic' (Fractal): a dark mosaic tile that lights up for good once LoopBot stands on it (CR-MOSAIC). */
/**
 * 'prop' (The Wonky Keep): a set piece that stands in the way like a wall: a surprise that hasn't
 * gone off yet (a coffin, a mystery crate, a hedge), what a surprise left behind (a fallen lid, a
 * boulder), or a cardboard cutout that TAVI can bonk flat (CR-SURPRISE, CR-BONK).
 */
export type TileType = 'floor' | 'wall' | 'gap' | 'switch' | 'door' | 'exit' | 'ice' | 'thin' | 'vent' | 'spinner' | 'mosaic' | 'prop';

export type Colour = 'r' | 'g' | 'b' | 'y';

export interface Tile {
  type: TileType;
  /** Base height, 0 to 3. */
  height: number;
  colour?: Colour;
  /** Vents only: the vent blasts on the steps where clock % cycle equals this. */
  phase?: number;
  /** Spinners only: 1 turns LoopBot clockwise (right), -1 anticlockwise (left). */
  spin?: 1 | -1;
  /**
   * The Wonky Keep: what is drawn on the tile. On a surprise tile, the surprise's kind; on a tile a
   * surprise changed, the kind that changed it (with `left` set); 'cutout' for a bonkable cutout.
   */
  prop?: SurpriseKind | 'cutout';
  /** The Wonky Keep: this tile is what a surprise left behind when it went off. */
  left?: boolean;
}

/**
 * The Wonky Keep (CR-SURPRISE): the kinds of surprise. Each one has two sides, and each side may
 * change tiles when the surprise goes off: a coffin lid falls one way or the other, a trapdoor
 * holds or opens, a track switch moves the exit, a mystery crate is empty or full of cows, a
 * boulder lands on one tile or another, a snow ledge holds or crumbles, a hedge stays open or grows
 * shut, a topiary sleeps or shuffles away.
 */
export type SurpriseKind = 'coffin' | 'trapdoor' | 'track' | 'crate' | 'boulder' | 'ledge' | 'hedge' | 'topiary';
export const SURPRISE_KINDS: readonly SurpriseKind[] = ['coffin', 'trapdoor', 'track', 'crate', 'boulder', 'ledge', 'hedge', 'topiary'];

/** One way a surprise can go: its name (what surprise_is asks about) and the tiles it changes. */
export interface SurpriseSide {
  name: string;
  /** Tiles that change when it goes off: t is a tile character (o is what the surprise left, a lid or a boulder). */
  set?: Array<Pos & { t: string; box?: number }>;
}

/**
 * A surprise on a Wonky Keep floor (CR-SURPRISE). It goes off on step `at` if that is set; else
 * when LoopBot stands on its tile (`on`), or else when LoopBot is on it or next to it.
 */
export interface Surprise extends Pos {
  kind: SurpriseKind;
  at?: number;
  on?: boolean;
  sides: [SurpriseSide, SurpriseSide];
}

/** The two partners of the Wonky Keep. TAVI bonks, NOODLE stretches. */
export type Buddy = 'TAVI' | 'NOODLE';
export const BUDDIES: readonly Buddy[] = ['TAVI', 'NOODLE'];

/** 'wait' (Heatwave): LoopBot stays put for one step, to let a vent blast pass. */
/**
 * 'tally_up' and 'tally_down' (Dockyard): add 1 to or take 1 from the tally, LoopBot's one number
 * (CR-TALLY). Counting moves nothing, so like a sensor it costs no step.
 */
/**
 * 'radio' and 'listen' (Precinct 404, CR-RADIO): on a partner floor, radio sends one call to the
 * other bot, and listen ("wait for radio") holds until a call has arrived, then uses it up. A radio
 * call is instant; waiting for one costs a step for every step spent waiting.
 */
/**
 * 'bonk' and 'stretch' (The Wonky Keep, CR-BONK and CR-STRETCH): TAVI bonks the cutout ahead flat
 * so LoopBot can roll over it; NOODLE stretches over the one-tile gap ahead and LoopBot rolls
 * across, two tiles in one step.
 */
export type Action = 'forward' | 'jump' | 'turn_left' | 'turn_right' | 'pick_up' | 'drop' | 'activate' | 'wait' | 'tally_up' | 'tally_down' | 'radio' | 'listen' | 'bonk' | 'stretch';

export const ACTIONS: readonly Action[] = [
  'forward',
  'turn_left',
  'turn_right',
  'jump',
  'pick_up',
  'drop',
  'activate',
  'wait',
  'tally_up',
  'tally_down',
  'radio',
  'listen',
  'bonk',
  'stretch',
];

/**
 * Actions that cost no step and move nothing: they change the tally (CR-TALLY), send a radio call,
 * or use up one that arrived (CR-RADIO). Waiting for a call that hasn't come is a 'wait' step.
 */
export const FREE_ACTIONS: ReadonlySet<Action> = new Set<Action>(['tally_up', 'tally_down', 'radio', 'listen']);

/** The tally goes from 0 to this. */
export const MAX_TALLY = 9;

/** A repeat block with this count repeats as many times as the tally says when it starts (CR-TALLY). */
export const BY_TALLY = 0;

export type FunctionName = 'F1' | 'F2' | 'F3';
export const FUNCTION_NAMES: readonly FunctionName[] = ['F1', 'F2', 'F3'];

/**
 * Precinct 404 (CR-PARTNER): on a partner floor the partner bot's own program lives in the F3
 * routine. The editor shows it as the partner's tab (DASH or LEDGER), never as a function to call.
 */
export const PARTNER_ROUTINE: FunctionName = 'F3';

/** The partner bots of Precinct 404. DASH is the detective; LEDGER, the captain, joins at the top. */
export type PartnerName = 'DASH' | 'LEDGER';
export const PARTNER_NAMES: readonly PartnerName[] = ['DASH', 'LEDGER'];

/**
 * Fractal (CR-RECUR): on a recursion floor every function has a depth n. Main sets it on each call
 * (1 to MAX_CALL_DEPTH), and a call made inside a function goes one level down, to n - 1. A call
 * that would reach depth 0 does nothing: that is the base case, `if n == 0: return`.
 */
export const MIN_CALL_DEPTH = 1;
export const MAX_CALL_DEPTH = 9;

/** heat_ahead (Heatwave): the tile ahead is a vent that will be blasting if LoopBot steps onto it now. */
/** facing_north (Twist): LoopBot faces north, the way the compass on the board points. */
/**
 * surprise_is (The Wonky Keep): the surprise on the tile ahead went the named way, once it has gone
 * off; with none there, the last surprise that went off (CR-SURPRISE).
 */
export type Sensor = 'wall_ahead' | 'box_ahead' | 'carrying' | 'on_target' | 'on_switch' | 'tile_is' | 'heat_ahead' | 'facing_north' | 'surprise_is';
export const SENSORS: readonly Sensor[] = ['wall_ahead', 'box_ahead', 'carrying', 'on_target', 'on_switch', 'tile_is', 'heat_ahead', 'facing_north', 'surprise_is'];

export interface Condition {
  sensor: Sensor;
  not?: boolean;
  /** Only for tile_is. */
  colour?: Colour;
  /** Only for surprise_is: the side's name, like "open". */
  value?: string;
}

/** A program is a tree of blocks (CR-4 to CR-7). Every block has a stable id for highlighting. */
export type Block =
  | { id: string; kind: 'action'; action: Action }
  /** times is 2 to 9, or BY_TALLY (0) for "repeat tally" (Dockyard). */
  | { id: string; kind: 'repeat'; times: number; body: Block[] }
  /** depth: Fractal only (CR-RECUR), the n a call from main starts its function at (default 1). */
  | { id: string; kind: 'call'; fn: FunctionName; depth?: number }
  | { id: string; kind: 'if'; cond: Condition; then: Block[]; else: Block[] }
  | { id: string; kind: 'while'; cond: Condition; body: Block[] };

export type Routine = 'main' | FunctionName;

export type Program = Record<Routine, Block[]>;

/** all_lit (Fractal): every mosaic tile on the floor has been lit (CR-MOSAIC). */
export type Goal = 'all_targets_filled' | 'bot_on_exit' | 'all_switches_on' | 'all_lit';

/** A command the palette can offer: an action, a control block, or a function call. */
/** 'repeat_tally' is a repeat block whose count is the tally (Dockyard). */
export type PaletteCommand = Action | 'repeat' | 'repeat_tally' | 'if' | 'while' | FunctionName;

export interface Pos {
  x: number;
  y: number;
}

export interface LevelFile {
  id: string;
  title: string;
  band: string;
  size: { w: number; h: number };
  tiles: string[];
  heights: string[] | null;
  boxes: Array<Pos & { count: number }>;
  targets: Array<Pos & { count: number }>;
  bot: Pos & { facing: Facing };
  goals: Goal[];
  commands: PaletteCommand[];
  slots: Partial<Record<Routine, number>>;
  par: { commands: number; steps: number };
  reference: string;
  hints: string[];
  story: { intro: string | null; outro: string | null };
  /**
   * Optional switch-to-door links. Not in the doc's example yet; when absent,
   * every switch toggles every door on the floor.
   */
  links?: Array<{ switch: Pos; doors: Pos[] }>;
  /** Sensors the if and while blocks can ask about on this floor (CR-5); defaults to wall_ahead. */
  sensors?: Sensor[];
  /** Rooftop pro mode (ED-11): the code view can be edited as text on this floor. */
  typing?: boolean;
  /**
   * Bug hunt floors: the program the player starts with (reference format). It almost works;
   * finding and fixing what's wrong is the puzzle.
   */
  starter?: string;
  /**
   * Heatwave vents (CR-VENT): how many steps one vent cycle lasts, 2 to 4 (default 2). Vent tiles
   * are 'v', 'w', 'x' and 'z' for phases 0 to 3: a vent blasts after every step that leaves the
   * clock (steps taken so far) at its phase, counted modulo the cycle.
   */
  ventCycle?: number;
  /**
   * Twin Spires (CR-TWIN): a second bot, Echo, that runs the same program as LoopBot, each with
   * its own copy, so its sensors read its own surroundings. LoopBot acts first in every step. A
   * bot that reaches an exit parks there and stops. bot_on_exit then needs both bots parked.
   */
  twin?: Pos & { facing: Facing };
  /**
   * Fractal (CR-RECUR): functions may call themselves. Main gives each call a depth n, every call
   * inside a function goes to n - 1, and a call at depth 0 does nothing. Mosaic tiles are 'm'.
   */
  recursion?: boolean;
  /**
   * Precinct 404 (CR-PARTNER): a partner bot with a program of its own (the PARTNER_ROUTINE). Each
   * step LoopBot acts first, then the partner; each counts as a wall to the other. A bot that
   * reaches an exit parks there and stops, and bot_on_exit needs both parked. The two can send each
   * other radio calls (CR-RADIO). `who` names the partner, DASH when not set.
   */
  partner?: Pos & { facing: Facing; who?: PartnerName };
  /**
   * The Wonky Keep (CR-SURPRISE): surprises that go one of two ways. A floor plays out in each
   * combination listed in `outcomes` (one side index per surprise; all of them when not set, at
   * most 4), and a program has to clear every one to clear the floor for real.
   */
  surprises?: Surprise[];
  outcomes?: number[][];
  /** The Wonky Keep: the partner this floor was built for (its special block is in commands). */
  buddy?: Buddy;
}

export interface Bot {
  x: number;
  y: number;
  facing: Facing;
  carrying: boolean;
  /** Precinct 404 (CR-RADIO): radio calls this bot has received and not yet used up. */
  radio?: number;
}

export interface World {
  w: number;
  h: number;
  tiles: Tile[][]; // [y][x]
  /** Box stack count per tile, [y][x]. */
  boxes: number[][];
  targets: Array<Pos & { count: number }>;
  /** Switch on/off, keyed "x,y". */
  switches: Record<string, boolean>;
  /** Door open/closed, keyed "x,y". */
  doors: Record<string, boolean>;
  links: Array<{ switch: Pos; doors: Pos[] }>;
  /** Thin ice that has cracked into a gap, keyed "x,y". */
  cracked: Record<string, boolean>;
  /** Steps taken so far (Heatwave vents run on it). */
  clock: number;
  /** Steps in one vent cycle; 0 on a floor with no vents. */
  ventCycle: number;
  /** Dockyard's tally: LoopBot's one number, 0 to MAX_TALLY. Starts at 0. */
  tally: number;
  bot: Bot;
  /** Twin Spires: Echo, the second bot (CR-TWIN). Precinct 404: the partner bot (CR-PARTNER). Null on every other floor. */
  twin: Bot | null;
  /** Precinct 404: the partner's name when `twin` is a partner with its own program, else null. */
  partner: PartnerName | null;
  /** Fractal: mosaic tiles that have been lit, keyed "x,y" (CR-MOSAIC). Empty on other floors. */
  lit: Record<string, boolean>;
  goals: Goal[];
  /** The Wonky Keep: the surprises as they go in this outcome (never changes during a run). */
  surprises?: Array<Surprise & { side: number }>;
  /** The Wonky Keep: which surprises have gone off, by index. */
  revealed?: boolean[];
  /** The Wonky Keep: the index of the last surprise to go off, or -1 (surprise_is reads it). */
  lastSurprise?: number;
  /** The Wonky Keep: which outcome of the floor this world plays (0 when there are no surprises). */
  outcome?: number;
  /** The Wonky Keep: cutouts bonked flat, keyed "x,y" (CR-BONK). */
  bonked?: Record<string, boolean>;
  /**
   * The Wonky Keep, solver only: the floor's other outcomes, each taking the same actions in step
   * (the Twin Spires pattern grown from 2 copies to N). `done` marks a copy that has cleared.
   */
  alts?: World[];
  done?: boolean;
}
