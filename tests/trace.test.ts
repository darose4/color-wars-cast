// @vitest-environment node
// traceLine(): each commentator line goes to Langfuse as a "commentary-line"
// generation, one trace per broadcast. Langfuse is faked, so these tests need
// no keys and no network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveCost, liveTokens } from "@/lib/ai/pricing";
import { traceLine } from "@/lib/cast/trace";
import type { TracedLine } from "@/lib/live/report";

type Body = Record<string, unknown> & { traceId?: string; trace?: Body };
const recorded = { generations: [] as Body[] };

// A fake @langfuse/tracing: it records each generation with its trace id (from
// parentSpanContext) and the trace attributes set by propagateAttributes().
vi.mock("@langfuse/tracing", async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  const { createHash } = await import("node:crypto");
  const traceAttributes = new AsyncLocalStorage<Body>();
  type Options = {
    asType?: string;
    startTime?: Date;
    parentSpanContext?: { traceId?: string };
  };
  return {
    startObservation: (
      name: string,
      attributes: Body,
      options: Options = {},
    ) => {
      const body: Body = {
        name,
        type: options.asType ?? "span",
        ...attributes,
        startTime: options.startTime,
        traceId: options.parentSpanContext?.traceId,
        trace: { ...traceAttributes.getStore() },
      };
      if (body.type === "generation") recorded.generations.push(body);
      return { end: (endTime?: Date) => void (body.endTime = endTime) };
    },
    propagateAttributes: <T>(params: Body, fn: () => T): T =>
      traceAttributes.run({ ...traceAttributes.getStore(), ...params }, fn),
    createTraceId: async (seed: string) =>
      createHash("sha256").update(seed).digest("hex").slice(0, 32),
  };
});

const usage = {
  promptTokenCount: 553,
  responseTokenCount: 151,
  thoughtsTokenCount: 82,
  promptTokensDetails: [
    { modality: "TEXT", tokenCount: 323 },
    { modality: "AUDIO", tokenCount: 205 },
  ],
  responseTokensDetails: [{ modality: "AUDIO", tokenCount: 151 }],
};

function aLine(over: Partial<TracedLine> = {}): TracedLine {
  return {
    broadcastId: "broadcast-1",
    gameId: "r01-s01",
    line: 3,
    kind: "play",
    energy: "HUGE",
    update: "[HUGE MOMENT, go wild] Bot 4 rips 21 squares off the gap!",
    transcript: "What a swing from Bot 4!",
    usage,
    sentAt: "2026-12-01T20:00:00.000Z",
    firstAudioAt: "2026-12-01T20:00:00.900Z",
    endedAt: "2026-12-01T20:00:04.000Z",
    latencyMs: 900,
    audioSeconds: 3.1,
    model: "gemini-3.8-live",
    voice: "Puck",
    persona: "Dash",
    tokens: liveTokens(usage),
    cost: liveCost(usage),
    ...over,
  };
}

beforeEach(() => {
  recorded.generations = [];
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
});

afterEach(() => vi.unstubAllEnvs());

describe("traceLine", () => {
  it("sends nothing without the Langfuse keys", async () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "");
    await traceLine(aLine());
    expect(recorded.generations).toEqual([]);
  });

  it("sends nothing when only one key is set", async () => {
    vi.stubEnv("LANGFUSE_SECRET_KEY", "  ");
    await traceLine(aLine());
    expect(recorded.generations).toEqual([]);
  });

  it("sends one commentary-line generation with the model, text, tokens, cost and times", async () => {
    const line = aLine();
    await traceLine(line);
    expect(recorded.generations).toHaveLength(1);
    const g = recorded.generations[0];
    expect(g.name).toBe("commentary-line");
    expect(g.type).toBe("generation");
    expect(g.model).toBe("gemini-3.8-live");
    expect(g.input).toBe(line.update);
    expect(g.output).toBe(line.transcript);
    expect(g.usageDetails).toEqual(line.tokens);
    expect(g.costDetails).toEqual(line.cost);
    expect(g.startTime).toEqual(new Date(line.sentAt));
    expect(g.endTime).toEqual(new Date(line.endedAt));
    // The first audio is the end of the latency: start to completionStartTime.
    expect(g.completionStartTime).toEqual(new Date(line.firstAudioAt!));
  });

  it("carries the game, line, energy, persona, voice, latency and audio length as metadata", async () => {
    await traceLine(aLine());
    expect(recorded.generations[0].metadata).toEqual({
      gameId: "r01-s01",
      line: 3,
      energy: "HUGE",
      persona: "Dash",
      voice: "Puck",
      latencyMs: 900,
      audioSeconds: 3.1,
    });
  });

  it("puts the lines of one broadcast in one trace and one session, named broadcast", async () => {
    await traceLine(aLine({ line: 1 }));
    await traceLine(aLine({ line: 2 }));
    await traceLine(aLine({ line: 3, broadcastId: "broadcast-2" }));
    const [a, b, c] = recorded.generations;
    expect(a.traceId).toBeTruthy();
    expect(b.traceId).toBe(a.traceId);
    expect(c.traceId, "another broadcast is another trace").not.toBe(a.traceId);
    expect(a.trace).toMatchObject({
      sessionId: "broadcast-1",
      traceName: "broadcast",
    });
    expect(c.trace).toMatchObject({
      sessionId: "broadcast-2",
      traceName: "broadcast",
    });
  });

  it("leaves out the first-audio time when no audio came", async () => {
    await traceLine(
      aLine({ firstAudioAt: null, latencyMs: null, audioSeconds: 0 }),
    );
    const g = recorded.generations[0];
    expect("completionStartTime" in g).toBe(false);
    expect(g.metadata).toMatchObject({ latencyMs: null, audioSeconds: 0 });
  });
});
