// Module 6, Step 2: what the live commentator is told. Each time it finishes
// a line, the app sums up what happened since (lib/cast/events.ts) and sends
// your text to the commentator, who answers it out loud.
//
// The text is plain English, at most 60 words, and starts with the energy tag
// (like "[HUGE MOMENT, go wild]"), which tells the commentator how loud to be.
// It names both players, says what CHANGED (not just the totals), gives the
// score only when update.showScore is true, and uses nothing but `update` and
// `state`, which only know the game so far. So it cannot spoil the result:
// only the "final" and "postgame" updates say who won.
//
// Nothing is made up. Every sentence states a fact that is in `update` or
// `state`, in neutral words. The excitement comes from the energy tag and the
// commentator's persona, never from a claim here ("unbelievable", "chasing",
// "needs an answer" and the like say things the data does not).
import {
  ENERGY_TAGS,
  TREND_TURNS,
  type LiveState,
  type LiveUpdate,
} from "@/lib/cast/events";
import type { Side } from "@/lib/cast/types";

/** The commentator is told at most this many words (the tag counts). */
const MAX_WORDS = 60;
/** Stop adding optional sentences here, to stay safely under MAX_WORDS. */
const SOFT_LIMIT = 54;
/** Squares that changed color before it is worth saying. */
const MIN_FLIPS = 5;

/**
 * Openings for a quiet stretch. Each one is true whenever there is nothing
 * to report: no lead change, no big swing and no bombs (a quiet update has
 * none of them). They rotate with the line number, so two quiet lines in a
 * row never start the same way.
 */
const NOTHING_NEW = [
  "No lead change since your last line.",
  "No big swing since your last line.",
  "No bombs since your last line.",
  "Since your last line there was no lead change, swing or bombs.",
  "No swing or bombs since your last line.",
];

const wordCount = (text: string) =>
  text.trim().split(/\s+/).filter(Boolean).length;

/** The `n`th option, wrapping around: this is how the wording rotates line by line. */
function pick<T>(options: T[], n: number): T {
  return options[((n % options.length) + options.length) % options.length];
}

const squares = (n: number) => `${n} square${n === 1 ? "" : "s"}`;
const other = (side: Side): Side => (side === "red" ? "blue" : "red");
const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when `name` is in `text` as a whole name ("Bot 1" is not in "Bot 10"). */
const mentions = (text: string, name: string) =>
  new RegExp(`(?<!\\w)${escapeRegExp(name)}(?!\\w)`).test(text);

/** Who is ahead by how much, in words. */
function gapText(gap: number, state: LiveState) {
  return gap === 0
    ? "level"
    : `${gap > 0 ? state.red : state.blue} ahead by ${Math.abs(gap)}`;
}

/** "Ada added 20 squares" or "Bo lost 3 squares" (flips can take squares away). */
function added(name: string, n: number) {
  return n >= 0 ? `${name} added ${squares(n)}` : `${name} lost ${squares(-n)}`;
}

/** The score sentence, worded differently from line to line. */
function scoreSentence(update: LiveUpdate, state: LiveState) {
  const red = `${state.red} ${state.score.red}`;
  const blue = `${state.blue} ${state.score.blue}`;
  return pick(
    [
      `It's ${red}, ${blue}.`,
      `The score: ${red}, ${blue}.`,
      `${red}, ${blue} on the board.`,
    ],
    update.line,
  );
}

/** The tag, then as many sentences as fit. The first sentence always goes in. */
function assemble(
  update: LiveUpdate,
  state: LiveState,
  sentences: string[],
): string {
  const tag = ENERGY_TAGS[update.energy];
  let text = tag;
  let used = wordCount(tag);
  for (const [i, sentence] of sentences.entries()) {
    const size = wordCount(sentence);
    if (i === 0 || used + size <= SOFT_LIMIT) {
      text += ` ${sentence}`;
      used += size;
    }
  }
  // Both players are named in every update.
  if (!mentions(text, state.red) || !mentions(text, state.blue))
    text += ` ${state.red} against ${state.blue}.`;
  // A last guard: never more than MAX_WORDS.
  return wordCount(text) > MAX_WORDS
    ? text.split(/\s+/).slice(0, MAX_WORDS).join(" ")
    : text;
}

/** Before turn 0: who plays, and each player's record from the other games. */
function pregame(update: LiveUpdate, state: LiveState): string[] {
  const side = (s: Side, color: string) => {
    const stake = state.stakes[s];
    return stake
      ? `${state[s]} takes ${color}, ranked ${stake.rank}, ${stake.w}-${stake.d}-${stake.l}, ${stake.points} points.`
      : `${state[s]} takes ${color}.`;
  };
  const { red, blue } = state.stakes;
  const apart = red && blue ? Math.abs(red.points - blue.points) : null;
  return [
    pick(
      [
        "Time for a Color Wars game.",
        "Welcome to Color Wars!",
        "Here is the matchup.",
      ],
      update.line,
    ),
    side("red", "red"),
    side("blue", "blue"),
    // Said only when both records are known.
    ...(apart === null
      ? []
      : [
          apart === 0
            ? "They are level on points."
            : `They are ${apart} points apart in the standings.`,
        ]),
  ];
}

/** The first update of the game. */
function start(update: LiveUpdate, state: LiveState): string[] {
  const open = pick(
    ["And we're off!", "Here we go!", "The game begins!", "Underway!"],
    update.line,
  );
  const first =
    update.turn === 0
      ? `${state.red} is on red and ${state.blue} is on blue.`
      : `${added(state.red, update.gained.red)} and ${added(state.blue, update.gained.blue)} in the first ${update.turn} turns.`;
  // The first update can cover several turns, so it can have a swing too.
  const swing = swingFact(update, state);
  return [
    `${open} ${first}`,
    ...(swing ? [swing] : []),
    scoreSentence(update, state),
  ];
}

/** One or two things that CHANGED since the last update, best first. */
function changes(update: LiveUpdate, state: LiveState): string[] {
  const n = update.line;
  const name = (side: Side) => state[side];
  const facts: string[] = [];

  if (update.comeback) {
    const c = name(update.comeback.side);
    const behind = update.comeback.behind;
    facts.push(
      pick(
        [
          `${c} was ${behind} squares behind and now leads.`,
          `Comeback: ${c} was ${behind} squares behind and is now in front.`,
          `${c} has taken the lead after being ${behind} squares behind.`,
          `${c} turned a ${behind}-square deficit into the lead.`,
        ],
        n,
      ),
    );
  } else if (update.leadChanges.length > 0) {
    const count = update.leadChanges.length;
    const last = update.leadChanges[count - 1].side;
    const l = name(last);
    const o = name(other(last));
    facts.push(
      count === 1
        ? pick(
            [
              `${l} takes the lead from ${o}.`,
              `New leader: ${l} moves ahead of ${o}.`,
              `${o} loses the lead, and ${l} is in front.`,
              `The lead changes hands, and ${l} moves ahead of ${o}.`,
            ],
            n,
          )
        : pick(
            [
              `The lead changes hands ${count} times, and ${l} is ahead of ${o} now.`,
              `${count} lead changes since your last line, with ${l} in front of ${o} now.`,
              `Back and forth: ${count} lead changes, and ${l} leads ${o} now.`,
            ],
            n,
          ),
    );
  }

  const swing = swingFact(update, state);
  if (swing) facts.push(swing);

  // A square or two flipping is not news. Say it only when a few flip or a bomb goes off.
  if (facts.length < 2 && (update.bombs > 0 || update.flipped >= MIN_FLIPS)) {
    const bombs =
      update.bombs > 0
        ? update.bombs === 1
          ? "a bomb went off"
          : `${update.bombs} bombs went off`
        : "";
    const flips =
      update.flipped >= MIN_FLIPS
        ? `${squares(update.flipped)} changed color`
        : "";
    const happened = [bombs, flips].filter(Boolean).join(" and ");
    facts.push(
      pick(
        [
          `${capitalize(happened)}.`,
          `On the board, ${happened}.`,
          `Meanwhile, ${happened}.`,
          `During this stretch, ${happened}.`,
        ],
        n,
      ),
    );
  }
  return facts;
}

/** The biggest move of the gap since the last update, with its number, if there was one. */
function swingFact(update: LiveUpdate, state: LiveState): string | null {
  if (!update.swing) return null;
  const s = state[update.swing.side];
  const amount = update.swing.amount;
  return pick(
    [
      `${s} moves the gap by ${amount} squares in a few turns.`,
      `A ${amount}-square swing for ${s} in a few turns.`,
      `The gap shifts ${amount} squares toward ${s} in a few turns.`,
      `${s} gains ${amount} squares on the gap in a few turns.`,
    ],
    update.line + 1,
  );
}

/** Nothing new happened: one fact from the running stats of the game so far. */
function story(update: LiveUpdate, state: LiveState): string {
  const { red, blue } = state;
  const gapNow = state.score.red - state.score.blue;
  const turnsLeft = state.lastTurn - state.turn;
  const candidates: string[] = [];

  if (Math.abs(gapNow - update.gapThen) >= 3)
    candidates.push(
      `Over this stretch, ${red} and ${blue} went from ${gapText(update.gapThen, state)} to ${gapText(gapNow, state)}.`,
    );
  if (update.gained.red !== 0 || update.gained.blue !== 0)
    candidates.push(
      `${added(red, update.gained.red)}, ${added(blue, update.gained.blue)}.`,
    );
  if (state.stalled) {
    const stuck = state[state.stalled.side];
    const moving = state[other(state.stalled.side)];
    candidates.push(
      `${stuck} has not added a square in ${state.stalled.turns} turns, and ${added(moving, state.momentum[other(state.stalled.side)])} in the last ${TREND_TURNS} turns.`,
    );
  }
  const { momentum } = state;
  if (momentum.red !== momentum.blue)
    candidates.push(
      `In the last ${TREND_TURNS} turns, ${added(red, momentum.red)} and ${added(blue, momentum.blue)}.`,
    );
  if (state.longestLead)
    candidates.push(
      `${state[state.longestLead.side]}'s longest lead so far is ${state.longestLead.turns} turns, over ${state[other(state.longestLead.side)]}.`,
    );
  if (state.biggestSwing)
    candidates.push(
      `The biggest swing so far was ${state.biggestSwing.amount} squares, in ${state[state.biggestSwing.side]}'s favor over ${state[other(state.biggestSwing.side)]}.`,
    );
  if (state.leadChanges > 0)
    candidates.push(
      `The lead has changed hands ${state.leadChanges} ${state.leadChanges === 1 ? "time" : "times"} between ${red} and ${blue}.`,
    );
  if (state.leader)
    candidates.push(
      `${state[state.leader]} is in front of ${state[other(state.leader)]}.`,
    );
  candidates.push(
    `${state.painted} percent of the board is painted, with ${turnsLeft} turns left for ${red} and ${blue}.`,
  );
  return pick(candidates, update.line);
}

/** The result of the game: only the final and the wrap-up may say it. */
function resultText(state: LiveState, wrapUp: boolean): string {
  const result = state.result;
  const winner =
    result?.winner === "red" || result?.winner === "blue"
      ? result.winner
      : null;
  if (winner) {
    const t = result?.territory;
    const score = t ? `, ${t[winner]} to ${t[other(winner)]}` : "";
    const reason = result?.reason ? ` on ${result.reason}` : "";
    return wrapUp
      ? `${state[winner]} takes it${score}.`
      : `${state[winner]} wins${score}${reason}.`;
  }
  if (result?.winner === "draw")
    return `${state.red} and ${state.blue} finish level, so it is a draw.`;
  return "The game is over.";
}

/** The last turn: the game is over, and who won. */
function final(update: LiveUpdate, state: LiveState): string[] {
  const open = pick(
    [
      "The game is over!",
      "That's the end of the game.",
      "The last turn is done.",
    ],
    update.line,
  );
  const swing = swingFact(update, state);
  return [
    `${open} ${resultText(state, false)}`,
    `At the end: ${state.red} ${state.score.red}, ${state.blue} ${state.score.blue}.`,
    ...(swing ? [swing] : []),
  ];
}

/** After the final: a short wrap-up, with the result and one fact about the game. */
function postgame(update: LiveUpdate, state: LiveState): string[] {
  const facts: string[] = [];
  if (state.leadChanges > 0)
    facts.push(
      `The lead changed hands ${state.leadChanges} ${state.leadChanges === 1 ? "time" : "times"}.`,
    );
  if (state.biggestSwing)
    facts.push(
      `The biggest swing was ${state[state.biggestSwing.side]}'s ${state.biggestSwing.amount} squares.`,
    );
  if (state.longestLead)
    facts.push(
      `${state[state.longestLead.side]} held the lead longest, ${state.longestLead.turns} turns.`,
    );
  facts.push(`${state.painted} percent of the board got painted.`);
  const open = pick(
    ["That's the game!", "That's the match.", "The game is done."],
    update.line,
  );
  return [
    `${open} ${resultText(state, true)}`,
    pick(facts, update.line),
    scoreSentence(update, state),
  ];
}

/**
 * One short update about `update`, in plain English, starting with its
 * energy tag. Uses only `update` and `state` (what has happened so far).
 */
export function describeUpdate(update: LiveUpdate, state: LiveState): string {
  switch (update.kind) {
    case "pregame":
      return assemble(update, state, pregame(update, state));
    case "start":
      return assemble(update, state, start(update, state));
    case "final":
      return assemble(update, state, final(update, state));
    case "postgame":
      return assemble(update, state, postgame(update, state));
    default: {
      const facts = changes(update, state);
      return assemble(update, state, [
        ...(facts.length > 0
          ? facts
          : [pick(NOTHING_NEW, update.line), story(update, state)]),
        ...(update.showScore ? [scoreSentence(update, state)] : []),
      ]);
    }
  }
}
