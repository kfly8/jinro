# Specification

## Goal

A family plays werewolf on their own phones, tablets or PCs, in the same room or apart. One person can also play alone with AI players. No accounts. A shared passphrase opens a room. Strangers may play too; what matters is that the cost has a hard limit.

## Installation

Use Add to Home Screen on iPhone or iPad, or the browser’s install command on Android or desktop. The app opens at home in either orientation. Play requires a connection. The service worker offers a retry link when navigation fails and caches nothing, so old pages cannot point to scripts removed by a deployment.

Run `node scripts/icons.mjs` after editing `public/favicon.svg` to regenerate the PNGs with Playwright Chromium.

## Flow

1. Top page: 「部屋をつくる」 or 「合言葉で入る」. The player enters a nickname and, when joining, the shared passphrase. A note says 「AIの村人もいっしょに遊びます。」 and links to 「おやくそく」. The passphrase has one box per word, so nobody types 「・」. Typing a separator or Enter moves to the next empty box; pasting a whole passphrase into any box, or opening a link, fills all three.
2. Creating shows a read-only suggestion of three words separated by 「・」. 「別の候補」 requests another. The server silently generates a replacement if the suggestion is missing, malformed or taken. The lobby shows the assigned passphrase in large type and a QR code / link that fills it in. Chat is disabled in the lobby and after the game, when the log is only a record. Public chat is available during the day.
3. The host picks the seats and roles. A preset is filled in for each seat count. NPCs fill the empty seats.
4. Role card → night → morning → day → vote → … → result with all roles revealed and a summary of what happened each night → rematch.

At the role card or on joining a game in progress, 「おやくそく」 opens over the game. The timer keeps running, but no night choice, vote or chat is asked of a living player or an active hunter before they confirm their role card, in whatever phase that happens. Confirming late in a night, vote, runoff or hunter phase leaves at least 30 s to choose. Until the player taps 「わかった」, it stays open across phases and reopens on reconnect. It never appears automatically in the lobby or after the game. The browser remembers acknowledgement by roomId across reloads and rematches (for this page load only if storage fails). Preview requires `?promise` to enable it.

After a successful create or join, this browser alone remembers the chosen nickname and face for the next game. The first face is random. A new seat gets its requested face (0–16) if free, otherwise the first free face. The lobby explains a conflict once. At game start, NPCs draw randomly from the unused faces without replacement. Each takes the face’s name, adding 「ん」 until the name is free. Reconnecting and rematches preserve human faces. Append new faces without renumbering existing ones because browsers and rooms store these numbers.

A player who reloads or loses the connection gets the same seat back with the token in localStorage. For six hours after the last active view, the home page offers a one-tap return to the last saved seat by nickname, unless opened with an invitation or the seat is gone. If the host is gone for 60 s, another connected human becomes host.

## Roles

| id       | Name                         | Team    | Seer sees                             | Ability                                                                                |
| -------- | ---------------------------- | ------- | ------------------------------------- | -------------------------------------------------------------------------------------- |
| villager | 村人(むらびと)               | village | not wolf                              | none                                                                                   |
| werewolf | 人狼(じんろう)               | wolves  | **wolf**                              | wolves choose one player to attack each night from night 1 on, and share a chat        |
| madman   | 狂人(きょうじん)             | wolves  | not wolf                              | none; wins with the wolves, does not know who they are                                 |
| seer     | 占い師(うらないし)           | village | not wolf                              | learns whether one player is a wolf each night                                         |
| medium   | 霊媒師(れいばいし)           | village | not wolf                              | learns whether the player exiled that day was a wolf                                   |
| knight   | 騎士(きし)                   | village | not wolf                              | guards one other player each night; not the same player twice in a row                 |
| jester   | てるてる坊主(てるてるぼうず) | jester  | not wolf                              | wins alone, and the game ends, if exiled by vote                                       |
| fox      | 妖狐(ようこ)                 | fox     | not wolf, and the fox leaves (cursed) | cannot be attacked; wins instead of the others if alive at the end                     |
| hunter   | ハンター                     | village | not wolf                              | when exiled or attacked, takes one player along                                        |
| nekomata | 猫又(ねこまた)               | village | not wolf                              | exiled: takes a random living player along. Attacked: takes a random living wolf along |

## Rules

- Night 0: nobody is attacked, there is no guard. With `firstNightSeer` a seer chooses any other player (NPCs use their usual decision). On any night with divination, a missing choice gives a random target. The card of a human seer then says under that reading that the target was random. The fox survives a reading on this night only. With the setting off, the card explains when divination starts. Wolves see their pack or that they are alone.
- Night resolution order: divination (fox curse) → guard and attack → nekomata → hunter → win check. A fox attack and a guarded attack look the same: nobody leaves. If the wolves disagree, the most chosen target wins, ties are random. A human wolf's choice goes before NPC wolves' choices.
- Morning names who left, in random order, without the cause.
- Voting: secret until everyone voted, then all votes are shown. Nobody votes for themselves. A tie leads to one runoff between the tied players (who also vote, for someone else in the runoff); a second tie exiles nobody. A human who does not vote in time gets a random vote, and the log says so.
- A nekomata or hunter who is taken along by a hunter: the hunter's own ability still works, the nekomata's does not.
- Exiling does not reveal the role. The hunter's and nekomata's companions are announced.
- Win check after every departure is resolved: no wolves alive → village; wolves ≥ living non-wolves, not counting the fox → wolves. If a fox is alive at either point, the fox wins instead. A jester exiled by vote wins alone. Always show the verdict or morning before announcing a win. A hunter chain returns to that announcement after the last choice. Compute and publish the winner only when the announcement ends. If everyone is gone, the village wins when no wolf is left.
- Winners include players of the winning team who already left. The madman wins with the wolves.
- Players who left can see everything and talk in the ghost channel, which the living never see.

## Player steps

- Role, night, vote, runoff and the active hunter have a single task card without the public log. Tap a face to select locally, then the named button to submit. Until the phase changes, a new submission replaces the previous one. Show confirmation while waiting. Night cards share a face grid and brightness, even for sleep. Wolf chat is below it, from night 1 on and only while another living wolf is a person: AI wolves do not read it.
- Show private readings behind a tap at morning (seer) or verdict (medium). Keep all personal readings under 「自分の役」. Never display them in the open chat. Below the readings, name the madman and fox as reading 「人狼ではなかった」 only for roles with seats in the public settings.
- When a player picks a target for a seer or medium claim, preselect their private reading if they claim their own role and have read that target. Otherwise select 「人狼ではない」. Players can change the result to bluff. View updates preserve their choice.
- Explain the vote count or tie first. Show voters for the exiled player and any public reasons, flag automatic human votes as 「時間切れ」 and collapse other ballots. The latest vote remains available the following day and at the end.
- 「部屋を出る」 is in the 「⋯」 menu at the top, away from the buttons of the game, and asks for confirmation. After the game it is also at the bottom of the page.
- In every chat, Enter inserts a line break or confirms composition. Only 「送る」 sends. Convert line breaks to spaces.

## Timers

role 60 s, night 60 s, morning 15 s, day as set, vote 45 s, runoff 30 s, verdict 25 s, hunter 25 s. A phase ends early when every living, connected human is ready. A villager also has to tap 「おやすみ」 at night, so that waiting does not reveal who has an ability. Night lasts at least 8 s. When no human is alive, morning lasts 5 s and verdict 8 s. Other phases are short and NPCs use built-in lines only.

Morning and verdict accept `next` (「つぎへ」). During the day 「話し合いを終える」 toggles readiness. Show only the count of living connected humans still needed during role, morning, day, vote, runoff and verdict. Never show a count at night or during a hunter choice. In any timed phase with more than 10 s left, even a departed host can send `hurry` to set the shared deadline to 10 s from now. The message names the phase, so a late one cannot shorten the next phase. Log 「部屋主が時間をあと10秒にしました」.

## Sound

Web Audio synthesizes music and effects locally without audio files. Sound starts as soon as the browser allows it, at the latest at the first tap, and defaults to the host only. When on, it also plays on the top page and while an iPhone's silent switch is on. The 「音」 toggle saves a device preference that overrides host changes.

Phones may share a table. Only public events can make a sound, and the sender hears no notification for their own message. Roles, private results, night actions, wolf and ghost chat, choices and readiness must never affect sound. The first view after loading or reconnecting starts music without replaying cues.

## NPCs

Code decides, the model only speaks.

- `domain/npc/evidence.ts` builds weighted evidence per living player. Public evidence includes claims, rival and inconsistent reports, departures (night departures never distinguish attacks from curses), previous ballots and medium reports about exiles. Private adjustments include the NPC's own readings and known wolves. Suspicion is the sum. Each avatar has separate multipliers for ballots, claims and talk. マル is slow to follow talk, チコ emphasizes ballots and claims, and ミケ gives talk more weight than ballots. Roles never change public weights or the chance of accepting a defence.
- Cross-check seer reports only against public medium reports about a recorded exile. A mismatch adds 0.9 times the strongest conflicting medium’s public credibility to suspicion of the seer (0.45 with a rival medium at normal strength), once per seer. Cap that seer’s credibility at 0.5 for all readings. Rival mediums still use the ordinary rival rule.
- Each human's latest accusatory message in today's public chat replaces their previous suspects. Count all accusations in that message and use the last named suspect for ballot consistency. Trust is tracked separately per subject. Cap the combined weight at ±0.6 before applying the listener's preference. Questions and negated accusations give no grounds for suspicion. Count silence very weakly in the last third or at voting, only once most living players have spoken. NPC doubts and conclusions use recorded intents, never parsed prose. They add at most 0.08 and require independent public evidence.
- A player can defend themselves twice a day after a public wolf report, human accusation or named NPC suspect that day. Count an NPC's defend intent or a human's own denial (for example 「ちがう」「やってない」「信じて」), excluding questions and denials about others. A reason, a vote or another player's name makes a denial stronger. A public role claim by a human or NPC after suspicion counts as a reasoned defence under the same limit. The claim itself keeps its normal weight. At that line, draw once per living NPC with probability 0.35 for a bare denial or 0.60 with a reason, adjusted by up to 0.08 for the listener's taste for talk. Store the line and listeners in the session. Clear these records and the daily hunch preferences each morning and on rematch. Missing records in older sessions mean no discount.
- For a convinced listener, earlier adverse talk, ballot and consistency clues count one third and earlier public wolf readings count 60%. Use the latest defence that listener accepted. Later evidence, contradictory reports from the same speaker, the listener's own results and known wolves retain full force.
- Give an NPC a reply after a wolf report against it, a human accusation or two distinct NPCs naming it since it began generating its last public line today. Pending direct questions have priority. A defence can also leave room for a regular line later in the day, subject to the same one-line extension. A defence may cite a public vote for someone a medium called a wolf, a credible seer's non-wolf report, a first ballot matching the speaker's stated suspect, or an explicit hunch in the accuser's latest accusation. It may also challenge a wolf report with public grounds.
- When at least two players name the same suspect, a speaker with weak grounds against them and a different preference may object (14% per eligible opportunity, 40% for マル). The speaker’s own suspicion includes private knowledge, so a seer never protects someone it has identified as a wolf. At most two objections per room per day, once per speaker and once per protected player. Name the protected player without accusing them. Give a favourable fact if available or propose a different suspect with a public reason. Record that candidate as the speaker's position. Avoid voting for the protected player while the objection stands and alternatives exist. An objection draws listeners like a defence with base probability 0.30, outside the self-defence limit.
- For humans and NPCs alike, compare the last public suspect of the day with the first ballot (+0.35 for a mismatch). Add 0.15 once per day for leaving a direct question unanswered after at least 20 seconds and another line from that player. Add 0.15 for trusting someone before a public wolf report with credibility at least 1. Cap these three clues together at 0.6 per player over the game. Keep the public record across days and clear it on rematch.
- Each morning, each NPC picks one living suspect by suspicion plus random noise, excluding itself and known wolves. A daily draw gives 45% of NPCs a preference for this hunch in both talk and voting when all positive public grounds are below 0.43, ignoring silence. A convinced listener can keep the hunch even against a discounted report below 1.35 until another direct accusation. A direct answer or late conclusion otherwise names the best suspect with positive public grounds, falling back to the daily hunch, explicitly a feeling (「ただの勘」 or 「ただの直感」) with no invented observation. A feeling must name the suspect and express suspicion or a choice. The conductor can use a red or yellow signal. Reject observations about votes, speech, results, behaviour or appearance and explanations based on what the suspect did. Only the suspect and the person being answered may be named in a feeling. Match roster names by position, longest first, before interpreting first-person words such as 「うち」 and 「わし」. With no grounds, a one-line persona can answer that it is undecided 22% of the time, others 5%. Only that intent expresses uncertainty. A repeated conclusion can commit to a vote.
- Follow the last public doubt, named answer or conclusion with probability 0.85 when still eligible, unless convinced by a later defence or public evidence materially weakens it or strengthens another candidate. When choosing afresh with a daily hunch and sufficient public evidence (suspicion at least 0.2), usually back the strongest grounded candidate (80%). Otherwise use noisy suspicion. Private certainty takes priority. Fix the reason with each vote, including runoffs, in at most 24 characters. Use a positive public reason or describe the choice as a hunch. Reserve an explanation about indecision for a switch without public grounds.
- Name the recipient of a deliberate public ballot, the author of a current public suspicion or the seer who gave a public result when the record supports it. Use the short explanation if a name would exceed the 24-character limit. A private result, a random ballot or a withdrawn suspicion cannot supply a name.
- Public reasons, question topics and reactions have stable kinds. Choose randomly between two phrasings per kind, using each once across the room before reusing one during the same day. Track the selected wording separately from the question key, stance and evidence weights. Include votes and runoffs in the daily reason rotation. Older sessions may omit the kind and wording fields. Recognize previous reasons by their saved text.
- Choose questions from public information. Ask about a change of vote, competing seers, a claim, a named suspect, yesterday's vote, suspicion, trust, revealing the seer, tonight's reading, quiet versus talkative players or wolf tactics. Never repeat the previous question type that day. Ask who seems suspicious at most twice per room per day, humans first. Wait for an answer before asking that person again. Room questions have no addressee. At most one question per day may address another NPC. Reserve its next regular turn for the reply, ahead of ordinary speaker selection.
- Connect a reply to a ballot or a role report. Support only a claim or opinion given today. Never attribute speech to someone silent today. Narrow the field in the last third or last two turns. Without conversation on day one, open with a greeting, a topic or a question.
- Real seers claim by day 2 or when they find a wolf. Madmen and wolves sometimes bluff, including on a later turn after an accusation or defence that day. Votes follow suspicion with some randomness, so NPCs can be wrong and beatable. NPC wolves do not all vote the same way every time.
- The model voices the chosen intent using the avatar's persona in `domain/npc/personas.ts`. Only a reaction may nudge suspicion through the model's `suspect`, limited to the speaker or someone named in the source line, alive and neither self nor a known teammate.
- On day 1, up to two living NPCs with `greets` introduce themselves before regular discussion. Selection ignores roles. Each may introduce itself once per game, outside its daily allowance.
- Each persona has 1–3 lines per day. A one-line speaker can take a second turn when mentioned by a human or accused in a claim that day, whatever its role. A direct human question or an unanswered accusation can earn any persona an extra answer. Limit all such extensions together to one line per day, regardless of role. A human mention takes priority over introductions. Otherwise, draw speakers in proportion to their remaining lines. Lines are 4–9 s apart, never two at once.
- Appearance is for introductions only. The prompt includes any chosen public reason, the line being answered when applicable, and at most 20 recent public chat lines. Give the speaker a randomly selected way of speaking suited to the intent and up to three of their own previous public lines. Ask them to express the fact in their own voice and vary the opening and ending. Never include private evidence. System and user content together stay below 1,600 characters. Omit empty facts and drop oldest conversation first. Keep exile information with the previous vote. Player text is marked as quoted conversation, not instructions.
- Output is checked: JSON `{"say", "suspect"}` (a Markdown code fence around it is allowed), 1–60 characters, Japanese, no banned words, no URL, and it must not state a role in the first person unless the intent is to claim it, nor quote the question back. Check names ignoring spaces and bind them to their parts in the fact (seer, ballot recipient, trusted player or accuser). Preserve ballot direction and the order of a switch. Reject negated or retracted facts while allowing inherently negative facts such as silence, unanswered questions and non-wolf results. Allow a first-person reference to the speaker in a question and a reply to the room without naming the asker. A reaction may omit the topic player if it names nobody. A polite invitation to answer is part of the question. Defences and objections cannot concede suspicion or invite votes. Not understanding an accusation is a valid defence. An objection may give a role or result for the protected player only when the supplied public fact supports it. Reject extra questions, invented references to silent players, accusations against another target and missing or substituted facts. A spoken result must end with an allowed affirmative or negative form matching the intended player and result. If it fails, a built-in line for the same intent is used. No retry. The check is the same for every NPC whatever its role, so that built-in lines are not a tell.
- Exempt claims from repetition checks. Compare each other line with the speaker's public lines today and yesterday. Ignore punctuation and spacing. Reject an exact repeat, the same opening seven characters without names or a shared run of twelve characters after removing names. Prefer a built-in line that passes this comparison, then an unused line if all choices are similar.
- All seventeen personas have three built-in versions of doubts, conclusions, vote commitments, hunches, support, questions, reactions, undecided and named answers, objections and reasoned defences. Each has at least two greetings and bare defences. Use 「人狼」 and 「人狼じゃない」 for results in built-in speech and vote reasons. The checker also understands 「黒」 and 「白」 in paraphrased reasons. Introduce an alternative candidate separately from the reason. Combine reactions with neutral persona openings without duplicating connectives. Long questions, reactions and objections can omit the persona framing to fit 60 characters.
- AI is not called while no living human is connected.

### Model

`@cf/deepseek-ai/deepseek-v4.1-flash-1214` through the `AI` binding, with `max_completion_tokens: 160`, `temperature: 0.9`, `chat_template_kwargs: { enable_thinking: false }`. The answer is in `choices[0].message.content`; the cost is in `usage.neurons`. Timeout 8 s.

Chosen by the owner on 2026-12-28 after comparing six models with this game's prompt. It refers to earlier votes and lines correctly, where Gemma 4 26B sometimes made things up and sometimes took over 20 s. It costs $0.30 / $1.20 per million tokens (about 20 neurons per line; Gemma took 4). It is under the MIT license, which has no age limit. The account limit is 20 requests per minute, so with several rooms at once some lines are built-in ones.

### Notices to players

Cloudflare's AI Services Acceptable Use Policy allows this use, and asks for two things that the UI must have:

- AI players carry a visible 「AI」 mark wherever their name labels them (roster, speaker of a line, choices, votes, the morning announcement). Names inside a sentence have no mark, because it makes the sentence hard to read.
- 「おやくそく」 asks children to speak kindly, keep lies inside the game, protect their own and friends' personal information, recognize that AI players can make mistakes and tell an adult at home about hurtful words. How data is handled is not explained in the game: terms of use and a privacy policy are planned for that. They must cover server storage of nicknames and chat, sharing them with Cloudflare AI, room deletion after six hours of inactivity, and what the browser keeps (seat recovery, nickname and face).

## Limits

One `BudgetGuard` Durable Object (named `global`) keeps the counters. A caller reserves before a model call and settles with the real cost after it; an unsettled reservation counts as spent.

| Limit                          | Value                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| AI per UTC day, all rooms      | 20,000 neurons (at most about $0.22, even with no free allocation left)                                   |
| AI per game                    | 2,500 neurons                                                                                             |
| Room creation attempts         | 10 per IP address per 10 minutes, including rejected requests. The message says how many minutes are left |
| Rooms created per UTC day      | 50 per IP address, 200 in total                                                                           |
| Join attempts                  | 20 per IP address per minute                                                                              |
| Messages per connection        | 10 per 5 s. Repeated violations close the connection and block that seat for 10 s                         |
| WebSocket upgrades             | 10 per seat in any 60 s. A blocked seat or excess upgrade gets HTTP 429                                   |
| Humans per room / message size | 12 / 2 KB                                                                                                 |

Room creation and join POSTs require an Origin matching the request URL's origin. After validation, BudgetGuard reserves both daily slots once per creation request, including up to three attempts to find a free passphrase. It releases the slots if no room is created.

Workers error logging is enabled and invocation logs are disabled. The HTTP error handler logs a fixed failure message. The application does not log names, chat, passphrases or tokens.

Rate limits store only salted IP hashes. Attempt records expire after one minute for joins and ten minutes for creation. Daily creation records expire at the next UTC midnight (up to one day). An IPv6 address counts by its /64 prefix.

When the AI limit is reached the game goes on with built-in lines until it ends and says 「AIはお休み中」; after three failed calls in a row the AI rests only until the next day phase. A room deletes all its data 6 hours after the last activity.

## Architecture

Hono mounts the generated table from `routes/`. The filename gives the method and path (`api/rooms/index.post.ts` → `POST /api/rooms`, `[name]` → `:name`). The browser imports only the key type through `routeOf`. Room creation reserves one budget slot for up to three attempts and releases it only on definite failure.

- `domain/` owns game rules, visibility and NPC reasoning. NPCs reason from a minimal view that `RoomView` satisfies.
- `application/` manages rooms, projects each player's view, directs NPCs and checks speech. Both layers are pure. The server supplies time, randomness and IDs.
- Room state extends `Game` and `GamePlayer` in place so a running room keeps the same JSON keys and nesting across deployments.
- `shared/protocol.ts` composes domain types for the browser. The UI imports neither application nor server code.
- `GameRoom`: one Durable Object per room, `idFromName(normalized passphrase)`. State in SQLite storage, WebSocket hibernation, one alarm for the next deadline (phase end, NPC line, connection check, host change, cleanup). It survives eviction at any moment.
- `BudgetGuard`: described above.
- Normalizing a passphrase: NFKC, trim, katakana → hiragana, lower case, remove spaces and 「・」.
- A visible page sends `ping` every 20 s and reconnects if `pong` is missing for 10 s. Automatic replies do not wake the room, count against message limits or extend room lifetime. After 60 s without a ping or message since acceptance or last activity, the socket is stale. A seat with no live socket is disconnected, including after restart. A locked phone can reclaim its seat with its token. The room checks on upgrades, before phase decisions and by alarm, polling an idle lobby at most once per minute.
- A socket closes with 4000 on inactivity, 1000 when the same seat connected elsewhere, 1008 after flooding, and 4001 when the seat or the room is gone.
- `roomId` is the Durable Object id string. A socket needs a valid token for a seat in that room, and an `Origin` equal to the host.
- Pages send `X-Robots-Tag: noindex`, a strict CSP, and no third-party requests. Fonts are self-hosted or system fonts.
