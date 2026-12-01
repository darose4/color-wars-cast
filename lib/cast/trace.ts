// Module 6, Step 4: send each commentator line to Langfuse, so you can see
// what the commentator costs. The app calls traceLine() on the server after
// every line, with its tokens, cost and timing in `line`, and sends (flushes)
// to Langfuse after it, so this file never flushes.
//
// In Langfuse, a broadcast is one TRACE (named "broadcast"), and each line the
// commentator says is one GENERATION in it (named "commentary-line"), with its
// tokens, cost and time. All the lines of one broadcast share a SESSION id, so
// the Sessions page shows one entry per game you watched.
import { propagateAttributes, startObservation } from "@langfuse/tracing";
import { isLangfuseConfigured, traceParent } from "@/lib/ai/langfuse";
import type { TracedLine } from "@/lib/live/report";

export async function traceLine(line: TracedLine): Promise<void> {
  // No keys: send nothing. The app works the same without Langfuse.
  if (!isLangfuseConfigured()) return;

  // The same trace for every line of one broadcast.
  const parentSpanContext = await traceParent(line.broadcastId);

  // The session and the name belong to the trace, so every line carries them.
  propagateAttributes(
    { sessionId: line.broadcastId, traceName: "broadcast" },
    () => {
      const generation = startObservation(
        "commentary-line",
        {
          model: line.model,
          // What the commentator was told, and what it said.
          input: line.update,
          output: line.transcript,
          // The first audio: Langfuse shows the time from the start to here
          // as the latency of the line.
          ...(line.firstAudioAt
            ? { completionStartTime: new Date(line.firstAudioAt) }
            : {}),
          usageDetails: line.tokens,
          costDetails: line.cost,
          metadata: {
            gameId: line.gameId,
            line: line.line,
            energy: line.energy,
            persona: line.persona,
            voice: line.voice,
            latencyMs: line.latencyMs,
            audioSeconds: line.audioSeconds,
          },
        },
        {
          asType: "generation",
          startTime: new Date(line.sentAt),
          parentSpanContext,
        },
      );
      generation.end(new Date(line.endedAt));
    },
  );
}
