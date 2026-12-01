# Color Wars Cast: economics

## 1. What one viewer costs

Where the numbers come from: Langfuse project `color-wars-cast` (US region), session (broadcast) ids `b8bfd8b8-1f5f-4fde-98ae-6e242b9fb9c6` (Fenrir) and `1c759c91-abf1-402e-9778-0a0ffffbd5a6` (Orus).
Game: `r01-s01` (red Bot 4 vs blue Bot 1). Voice: Fenrir. Persona: Bob Thunderhauser.
Both runs played the whole game at 1x, with the wrap-up, on 1 December 2026.

| Number                                 | Value    | Where I found it                                                |
| -------------------------------------- | -------- | --------------------------------------------------------------- |
| Lines in the broadcast                 | 18       | Langfuse: generations in the trace                              |
| Cost per line (average)                | $0.0102  | Langfuse: trace cost / lines ($0.1834 / 18)                     |
| Cost per game (one 2-minute broadcast) | $0.1834  | Langfuse: the trace's total cost                                |
| Latency (update to first audio, avg)   | 1,114 ms | Langfuse: the generations' latency (metadata `latencyMs`)       |
| Audio seconds per game                 | 150.4 s  | Langfuse metadata `audioSeconds`, added up over the lines       |
| Cost per viewer-hour                   | $4.15    | Cost per game x (60 / game minutes) = $0.1834 x (60 / 2.65 min) |

The game was 159 seconds long (2.65 minutes), so a viewer-hour is about 22.6 games, each in its own live session.

Which part costs the most: audio in. It is 59% of the bill ($0.109 of $0.183), then audio out 25% ($0.046), text in 10% ($0.018) and thinking 6% ($0.010). The model hears its own earlier speech again on every line, so input grows through a game: 937 tokens on line 1 and 6,166 on the last line, and a line costs $0.0056 at the start and $0.0163 at the end.

Note: Langfuse's own "tokens in" total adds the text and audio breakdown on top of the total, so it shows about double. The real tokens for this run were 64,625 in and 6,172 out. The costs are not affected.

## 2. Two voices or two personas

I compared: two voices, Fenrir and Orus, on the same game (`r01-s01`, 1x, same persona and same updates).

|                               | Option A: Fenrir                      | Option B: Orus |
| ----------------------------- | ------------------------------------- | -------------- |
| Cost per game                 | $0.1834                               | $0.1396        |
| Cost per line                 | $0.0102                               | $0.0093        |
| Audio seconds per game        | 150.4                                 | 111.7          |
| Latency (average)             | 1,114 ms                              | 1,140 ms       |
| Which sounded better, and why | It fit the idea I had in mind better. | Not my pick    |

Orus is cheaper: $0.044 less per game, 24% less, and about $0.97 less per viewer-hour ($3.18 against $4.15). It spoke less: 15 lines and 112 seconds of audio against Fenrir's 18 lines and 150 seconds. The delay to first audio is about the same. Fenrir sounded better to me. At my price of $8.50 per viewer-hour, Fenrir keeps a 51% margin and Orus would keep 63%, so the better voice costs about 11 points of margin. I keep Fenrir.

## 3. My price

Model (pick one): sponsor read (free for viewers).

|                                       | Value                                 |
| ------------------------------------- | ------------------------------------- |
| Price                                 | $8.50 per viewer-hour, from a sponsor |
| Cost to serve that unit               | $4.15                                 |
| Gross margin = (price - cost) / price | 51.1%                                 |

How I worked out the cost of one unit: a viewer-hour is about 22.6 games of 2.65 minutes (60 / 2.65), each its own live session at $0.1834, so 22.6 x $0.1834 = $4.15. I set the price to give about a 50% margin: $4.15 / (1 - 0.5) = $8.31, rounded up to $8.50. A sponsor pays $8.50 for each hour one viewer listens, for example $850 for 100 viewer-hours.

Why a customer would pay this price: a sponsor reaches the classmates who built the bots, while they watch the games they care about most, and the sponsor's message is read by Bob Thunderhauser in the same big voice.

### What a viewer sees on the pricing page

Watch every Color Wars game live, free. Bob Thunderhauser calls the action, and a sponsor pays the bill.

## 4. One residual risk

Sponsors won't pay that much. The price is an assumption: nobody has agreed to pay $8.50 per viewer-hour. The break-even is $4.15 per viewer-hour with Fenrir ($3.18 with Orus), so if sponsors pay less than that, I lose money on every viewer. If the numbers are wrong I would reevaluate at the time I learn of it.

## The show

The audience is the classmates who built the bots, watching their own games again. The pre-game show gives each bot's rank and record, so there is something to root for. During the game Bob tells what changed (a comeback, a lead change, a swing with its number) and roars on huge moments. In the quiet stretches he drops low and tells a story from the running stats. The captions carry the same words, so a viewer can read at their own pace or look back.
