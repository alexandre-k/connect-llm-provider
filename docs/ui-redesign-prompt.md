# Prompt for Google Stitch: redesign the connect-llm-provider UI

Paste the text below into Google Stitch (stitch.google.com). It describes every state the
component really has, so the designs can be built without inventing features.

---

Design the UI of "connect-llm-provider", a small web component (a custom element with
Shadow DOM) that a website drops in so its visitors can use their own AI account. The
visitor picks a provider, approves a key on the provider's own site in a small popup
window, and comes back; the key is saved in their browser only. No key is ever typed or
copied.

Design two things:

1. The component itself, as a self-contained panel about 360 to 440 px wide.
2. A minimal demo page around it: a centered hero with a one-line title ("Let visitors
   bring their own AI"), one short paragraph explaining the component, the component in
   the middle with its Connect button clearly visible above the fold, then a small "Try
   the key" card (a text box and a Send button that answers with the model's reply) and a
   short "How it works" list of four steps with a code sample.

Constraints, which matter more than the look:

- Framework-agnostic. It must look right on a page using Tailwind, Bootstrap, plain CSS
  or nothing. Plain HTML and CSS only, no framework classes inside the component.
- Themeable from outside through CSS custom properties: background, surface, surface-2,
  hover, ink (text), muted text, line, strong line, accent, accent hover, text on accent,
  success, warning, danger, corner radius, body font, display font, monospace font.
  Show a light theme and a dark theme made only by changing those properties, plus one
  example where a host site restyles it with its own brand color and radius.
- Mark the stylable pieces so a host can target them with ::part(): the panel, header,
  status line, notice, provider tile, Connect button, limit fields, connected details,
  saved list, footer.
- Slots before and after the provider list for the host's own cards.
- Accessible: WCAG 2.2 AA contrast, visible focus rings, every control reachable and usable
  with the keyboard, real labels on every field, status changes announced (aria-live),
  touch targets at least 44 px, works with reduced motion.
- Responsive: comfortable from a 320 px phone to a desktop sidebar.
- Short, plain words. All text must be replaceable for translations.

The component's parts and states (design each one):

- Header: title "Choose your AI", one line of explanation, and a status line: "Not
  connected yet", "Connecting to OpenRouter…", or "In use: OpenRouter · model · key …abcd ·
  goes to openrouter.ai" with a "Manage this key on OpenRouter" link.
- Provider list: one tile per provider, each with a mark (initials), name, a short "by"
  line, one fact ("Starts on a free model with a daily limit"), and its own Connect
  button. Some providers have a choice of account region (US account / EU account) as a
  two-option toggle. The button reads "Connect", "Use saved key" when a key for that
  provider is already saved in this browser (with a note "A key (…abcd) is saved in this
  browser; Connect uses it again"), or "Get a new key" when connected.
- Limits for the new key, inside a tile, shown only for providers that take them:
  spending limit (a number, in USD or another unit such as "pollen", optional maximum,
  empty means no limit), "Limit starts over" (never, daily, weekly, monthly), and "Key
  expires after" (provider's default, 1 hour, 1 day, 7 days, 30 days, 90 days, 180 days,
  1 year, never). A note says these are suggested to the provider, where the visitor can
  still change them. A provider without these options shows one line instead ("The
  wallet sets what the key may spend in its own window").
- Waiting: while the provider's window is open the tile shows "Finish picking a spending
  limit in the openrouter.ai tab. This panel updates as soon as you approve.", with "Open
  tab again" and "Cancel". While a saved key is being checked: "Checking the key saved
  in this browser…" with Cancel.
- Unavailable: a tile can be disabled with a reason ("Sign-in needs this page open over
  https, or on localhost", "…in its own tab", "This browser can't open the sign-in
  window").
- Notices at the top of the panel: success ("Connected to OpenRouter. Your key is saved in
  this browser."), reused ("Connected with the key already saved in this browser. No new
  key was made."), neutral ("The sign-in was cancelled. Nothing changed."), and an error
  alert with a title ("Access wasn't approved on OpenRouter"), the reason in one sentence
  and a "Try again" button. Error reasons include: denied, cancelled, pop-up blocked,
  reply not for this sign-in, wrong issuer, took too long, the provider didn't hand over
  the key, the browser wouldn't keep the key, and "the saved key no longer works (expired,
  revoked or out of credit), so it was removed".
- Connected tile: a "Connected" badge, "Limit: $10.00 (resets monthly) · expires
  12/31/2027", a model picker (a select filled from the provider's model list), "Test
  connection" with its result line (working / refused with error 401 / error 500 / can't
  reach the provider), "Disconnect" (danger style), and a note that Disconnect keeps the
  key saved and Remove forgets it.
- Saved in this browser: a list of saved setups, each with name, model, provider site, key
  ending and limit; the one in use has an "In use" badge; each row has Use and Remove;
  at the bottom "Forget all saved setups" with an in-panel confirmation ("Forget all" /
  "Keep them"), not a browser dialog. Empty state: "No saved setups yet."
- Footer: one privacy line ("Keys stay in this browser and go only to the service you
  pick.").
- Optional host cards in the slots, for example a greyed "Built-in helper — coming soon"
  card, to show how host content sits next to the component's own.

Show these frames: first visit (nothing saved), limits being picked, waiting for the
provider's window, connected with test passed, connected with test refused, error alert,
saved list with two setups and the forget-all confirmation, a disabled tile on an insecure
page, and the demo page in light and dark, on mobile and desktop.

Keep the visual style calm and trustworthy: the visitor is handing over spending power, so
the limit and expiry must be easy to read before they approve, and the Connect button must
be the obvious first action.
