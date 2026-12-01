// @vitest-environment node
// describeUpdate(): what the live commentator is told. These tests replay real
// games the way the app does (pre-game, start, an update every few seconds,
// final, wrap-up) and check every update. No AI, no network, no keys.
import { describe, expect, it } from "vitest";
import { describeUpdate } from "@/lib/cast/describe";
import {
  ENERGY_TAGS,
  TREND_TURNS,
  type LiveUpdate,
  postgameUpdate,
  pregameUpdate,
  stateAt,
  summarizeSince,
} from "@/lib/cast/events";
import { listGames, loadGame } from "@/lib/cast/game";
import type { Game } from "@/lib/cast/types";
import { fakeGame } from "./helpers/game";

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const opening = (text: string) =>
  text
    .replace(/^\[[^\]]*\]\s*/, "")
    .split(/\s+/)
    .slice(0, 3)
    .join(" ");
const RESULT_WORDS = /\bwins?\b|\bwon\b|\bfinal\b|\bbeats?\b/i;

/** Every update the commentator would get in one game: about one per 45 turns. */
function broadcast(game: Game, every = 45) {
  const last = game.turns.length - 1;
  const out: { update: LiveUpdate; index: number }[] = [
    { update: pregameUpdate(game), index: 0 },
  ];
  let line = 2;
  let from = 0;
  for (let to = 0; ; line++) {
    const next =
      to === 0 && from === 0
        ? Math.min(every, last)
        : Math.min(to + every, last);
    out.push({ update: summarizeSince(game, from, next, line), index: next });
    from = next;
    to = next;
    if (next === last) break;
  }
  out.push({ update: postgameUpdate(game, line), index: last });
  return out;
}

const text = (game: Game, item: { update: LiveUpdate; index: number }) =>
  describeUpdate(item.update, stateAt(game, item.index));

describe("describeUpdate on real games", () => {
  it("writes a valid update for every moment of several real games", async () => {
    const ids = listGames()
      .map((g) => g.id)
      .filter((_, i) => i % 9 === 0);
    expect(ids.length).toBeGreaterThanOrEqual(5);
    for (const id of ids) {
      const game = await loadGame(id);
      for (const item of broadcast(game)) {
        const { update } = item;
        const state = stateAt(game, item.index);
        const out = describeUpdate(update, state);
        const label = `${id} ${update.kind} line ${update.line}`;
        expect(out.startsWith(`${ENERGY_TAGS[update.energy]} `), label).toBe(
          true,
        );
        expect(words(out), `${label}: at most 60 words`).toBeLessThanOrEqual(
          60,
        );
        expect(
          out.replace(/^\[[^\]]*\]/, ""),
          `${label}: no JSON or tags`,
        ).not.toMatch(/[{}[\]]/);
        // Both players, as whole names ("Bot 1" must not count for "Bot 10").
        for (const name of [game.red, game.blue])
          expect(out, `${label}: names ${name}`).toMatch(
            new RegExp(`(?<!\\w)${name}(?!\\w)`),
          );
        if (update.showScore) {
          expect(out, `${label}: red score`).toContain(String(state.score.red));
          expect(out, `${label}: blue score`).toContain(
            String(state.score.blue),
          );
        }
        if (update.swing)
          expect(out, `${label}: the swing`).toContain(
            String(update.swing.amount),
          );
        if (update.kind !== "final" && update.kind !== "postgame")
          expect(out, `${label}: no result before the end`).not.toMatch(
            RESULT_WORDS,
          );
      }
    }
  });

  it("makes nothing up: no hype or claims the data does not back", async () => {
    // Words that said more than the data does (the excitement comes from the
    // energy tag and the persona, never from these updates).
    const MADE_UP =
      /unbelievable|\brips?\b|stalk|\bchas(?:e|es|ing)\b|hanging on|needs an answer|carries on|breather|hold your breath|steady now|big one|every square matters|good evening|wide open|blinks|nobody knows|\bhole\b|erased|\bedges? past\b|in a flash|in moments|take stock|quiet moment/i;
    for (const id of ["r01-s01", "r01-s02", "r01-s04"]) {
      const game = await loadGame(id);
      for (const every of [25, 45, 90])
        for (const item of broadcast(game, every))
          expect(text(game, item), `${id} every ${every}`).not.toMatch(MADE_UP);
    }
  });

  it("says no number that is not in the data", async () => {
    const numbersIn = (value: unknown) =>
      (JSON.stringify(value).match(/\d+/g) ?? []).map(Number);
    for (const id of ["r01-s01", "r01-s02", "r01-s04", "r02-s01"].filter((id) =>
      listGames().some((g) => g.id === id),
    )) {
      const game = await loadGame(id);
      for (const every of [25, 45, 90])
        for (const item of broadcast(game, every)) {
          const state = stateAt(game, item.index);
          const { update } = item;
          // Everything in the update and the state, plus the few sums the text works out.
          const allowed = new Set<number>([
            ...numbersIn(update),
            ...numbersIn(state),
            Math.abs(state.score.red - state.score.blue),
            Math.abs(update.gapThen),
            state.lastTurn - state.turn,
            TREND_TURNS, // the look-back window of the momentum numbers
            ...(state.stakes.red && state.stakes.blue
              ? [Math.abs(state.stakes.red.points - state.stakes.blue.points)]
              : []),
          ]);
          const out = describeUpdate(update, state).replace(/^\[[^\]]*\]/, "");
          for (const n of (out.match(/\d+/g) ?? []).map(Number))
            expect(
              allowed.has(n),
              `${id} line ${update.line}: ${n} in "${out}"`,
            ).toBe(true);
        }
    }
  });

  it("never starts two lines in a row the same way", async () => {
    for (const id of ["r01-s01", "r01-s02", "r01-s04"]) {
      const game = await loadGame(id);
      for (const every of [25, 45, 90]) {
        const lines = broadcast(game, every).map((item) =>
          opening(text(game, item)),
        );
        for (let i = 1; i < lines.length; i++)
          expect(lines[i], `${id} every ${every}: line ${i + 1}`).not.toBe(
            lines[i - 1],
          );
      }
    }
  });

  it("rotates its wording: the same quiet stretch is told differently on different lines", async () => {
    const game = await loadGame("r01-s01");
    const to = 600;
    const told = new Set(
      Array.from({ length: 12 }, (_, k) =>
        describeUpdate(summarizeSince(game, 500, to, 4 + k), stateAt(game, to)),
      ),
    );
    expect(
      told.size,
      "twelve lines, at least six different texts",
    ).toBeGreaterThanOrEqual(6);
  });

  it("cannot spoil: a different future does not change anything told before the end", async () => {
    const game = await loadGame("r01-s01");
    const twist = await loadGame("r01-s01");
    const last = game.turns.length - 1;
    for (const t of twist.turns.slice(700))
      Object.assign(t, { red: 5, blue: 900 });
    twist.result = {
      winner: "red",
      reason: "territory",
      territory: { red: 1, blue: 0 },
    };
    for (const item of broadcast(game).filter(
      (i) => i.index < 700 && i.update.kind !== "final",
    )) {
      // The same update, rebuilt from the game with the different future.
      const update =
        item.update.kind === "pregame"
          ? pregameUpdate(twist)
          : summarizeSince(
              twist,
              item.update.fromTurn,
              item.index,
              item.update.line,
            );
      expect(text(twist, { update, index: item.index })).toBe(text(game, item));
    }
    expect(last).toBeGreaterThan(700);
  });

  it("says who won only in the final and the wrap-up, with the official result", async () => {
    const game = await loadGame("r01-s01");
    const items = broadcast(game);
    const final = items.find((i) => i.update.kind === "final")!;
    const wrap = items.at(-1)!;
    const winner = game.result.winner === "red" ? game.red : game.blue;
    const loser = game.result.winner === "red" ? game.blue : game.red;
    const t = game.result.territory!;
    const [high, low] = [Math.max(t.red, t.blue), Math.min(t.red, t.blue)];
    for (const item of [final, wrap]) {
      const out = text(game, item);
      expect(out).toContain(winner);
      expect(out).toContain(`${high} to ${low}`);
      expect(out).toContain(loser);
    }
    expect(text(game, final)).toMatch(/\bwins?\b|\bover\b/i);
  });
});

describe("describeUpdate wording", () => {
  const game = fakeGame(
    Array.from({ length: 200 }, (_, i) => [5 + i, 5 + i]),
    { winner: "draw", reason: "territory", territory: { red: 300, blue: 300 } },
  );

  it("opens with the pre-game stakes: both records and ranks, in the tag's energy", () => {
    const withStakes: Game = {
      ...game,
      stakes: {
        red: { rank: 2, points: 30, w: 10, d: 0, l: 5 },
        blue: { rank: 7, points: 20, w: 6, d: 2, l: 7 },
      },
    };
    const out = describeUpdate(
      pregameUpdate(withStakes),
      stateAt(withStakes, 0),
    );
    expect(out.startsWith(ENERGY_TAGS.EXCITED)).toBe(true);
    for (const part of ["10-0-5", "6-2-7", "ranked 2", "ranked 7", "10 points"])
      expect(out).toContain(part);
    expect(out).not.toMatch(RESULT_WORDS);
  });

  it("still works when the records are not known", () => {
    const out = describeUpdate(pregameUpdate(game), stateAt(game, 0));
    expect(out).toContain("Ada");
    expect(out).toContain("Bo");
    expect(words(out)).toBeLessThanOrEqual(60);
  });

  it("only mentions flipped squares when a few flip or a bomb goes off, not for one square", () => {
    const quiet = summarizeSince(game, 50, 100, 3);
    const one = describeUpdate(
      { ...quiet, flipped: 1, bombs: 0 },
      stateAt(game, 100),
    );
    expect(one).not.toMatch(/changed color|bombs? went off/i);
    const many = describeUpdate(
      { ...quiet, flipped: 9, bombs: 0 },
      stateAt(game, 100),
    );
    expect(many).toMatch(/9 squares changed color/);
    const bomb = describeUpdate(
      { ...quiet, flipped: 0, bombs: 2 },
      stateAt(game, 100),
    );
    expect(bomb).toMatch(/2 bombs went off/);
  });

  it("calls a drawn game a draw, without picking a winner", () => {
    const last = game.turns.length - 1;
    const final = describeUpdate(
      summarizeSince(game, 150, last, 9),
      stateAt(game, last),
    );
    expect(final).toMatch(/draw/i);
    expect(final).toContain("Ada");
    expect(final).toContain("Bo");
  });

  it("does not mistake Bot 1 for Bot 10 when checking that both players are named", () => {
    const bots = { ...game, red: "Bot 1", blue: "Bot 10" };
    const out = describeUpdate(
      summarizeSince(bots, 50, 100, 3),
      stateAt(bots, 100),
    );
    expect(out).toMatch(/(?<!\w)Bot 1(?!\w)/);
    expect(out).toMatch(/(?<!\w)Bot 10(?!\w)/);
  });
});
