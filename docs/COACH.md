# Coach (v13)

Files: `coach13.js`, `coach13.css`. Test: `node scripts/v13-coach-check.cjs` (WebKit, port 8178).

## Open it

- The 48 px chat button (`#open-coach`, label "Coach") next to Settings.
- Settings → Coach → "Open Coach" (`#settings-coach`).
- Full-height dialog. Escape or × closes it. Focus stays inside while it is open.

## What runs on the phone (always)

The coach reads plain sentences and acts on this member's journal. Nothing goes online.

| Say | Result |
|---|---|
| "2 eggs and a shake", "150 g rice this morning", "had my usual lunch yesterday" | Logs food. Asks for the day, food or amount if unclear. Undo in the chat and in the toast. |
| "remove the shake", "that was 3 eggs not 2" | Asks Remove / Change first. Undo. |
| "plan a shake for tomorrow", "move it to Thursday", "drop the shake on Friday" | Changes planned items. Drop asks first. |
| "extend the bulk by 2 weeks", "start the cut today" | Shows the new dates. Saves only on "Save plan". Targets change only on "Apply targets". |
| "set protein to 200", "calories 2400" | Shows old → new. Saves only on "Apply targets" (from today on, dated). |
| "what should I eat next?", "what did I eat yesterday?", "what's my gym session?", "how am I tracking this week?", "weight?", "what phase am I in?", "what's left today?" | Answers from the journal. |

Unknown food: asks for kcal and protein, or opens Ask AI (the existing food scan sheet).

Guards (each has a test in the suite):

- An open question takes only a bare answer ("2", "150 g", "3 eggs", "350 kcal 30 g protein"). Any other message runs as a new message.
- A question ("did I log…?", "should I drop…?", "how do I remove…?") never logs, plans, removes or edits. Questions about your own numbers are still answered here. Other questions go online when the switch is on.
- Times ("at 3pm"), dates ("the 5th") and spans ("2 days ago") are never amounts. "2 days ago", "the 5th", "next week" or "last week" gets "Which day?".
- Plans never move to a past day.
- "bump protein 20g" asks for the new number. "2,400" reads as 2400.

## What goes online

- Online answers come with Crew approval. Each member can switch them off on their phone.
- Only questions the local coach cannot answer go online.
- Every send re-checks the switch, Retry included. With the switch off, nothing is sent.
- Only path: `window.CHADCrew13.coach(messages)` (signed Crew request, `POST /coach`).
- Body is exactly `{messages:[{role:"user"|"assistant",content}]}`: the last 6 online turns. Local answers and the journal are never sent.
- "Add my numbers" chip puts a short editable summary into the composer. It sends nothing by itself.
- Replies use headings and dot points. Tap Save as PDF for an on-device preview, then Print or save PDF.

Errors:

| Code | Message |
|---|---|
| off, not-deployed | Online answers aren't switched on yet. |
| not-joined, not-approved | Join Crew first + "Open Crew" button. |
| offline | Offline. Logging still works. |
| busy | Busy, try again in a minute. |
| anything else | Could not get an answer + Retry. |

## Backend dependency

Codex owns `POST /coach` on the Crew Worker (Workers AI). Until it is deployed, the coach shows "Online answers aren't switched on yet". The suite tests against a mock only.

## Storage (this phone only)

- `chad.coach13.chat.<memberId>`: last 60 messages.
- `chad.coach13.ai.<memberId>`: `"1"` when online is on.
- Storage full: the chat keeps working in memory and says "Chat not saved on this phone". The food log is safe.
- Clear chat asks first, then offers Undo.

## Test

```
node scripts/v13-coach-check.cjs
```

Needs Playwright at `/Users/arjunsharma/chad-webkit/node_modules/playwright`. Synthetic data only. Screenshots go to the scratchpad `coach-shots/` folder.
