// styles.js - the component's stylesheet, after the "Choose your AI" design in design/
// (code.html and screen.png). It is applied as a constructed stylesheet (adoptedStyleSheets),
// so it needs no inline <style> and no 'unsafe-inline' in the page's Content Security Policy.
//
// Theme it three ways, from lightest to heaviest:
//   1. theme="light" | "dark" | "auto" on the element (light follows the page by default).
//   2. --llm-* custom properties on the element (colors, radius, fonts).
//   3. ::part() for anything else: panel, header, status, notice, provider-tile,
//      connect-button, key-field, endpoint-fields, limit-fields, connected-details,
//      own-model, saved-list, footer.
// Nothing leaks out of the shadow root, so it sits next to any CSS framework.

export const CSS = `
:host {
  // Spec: CSS light-dark() (colors follow color-scheme)
  --llm-bg: light-dark(#f8f9fb, #111415);
  --llm-surface: light-dark(#ffffff, #191c1e);
  --llm-surface-2: light-dark(#f2f4f6, #222628);
  --llm-hover: light-dark(#e7e8ea, #2c3134);
  --llm-ink: light-dark(#191c1e, #e1e3e4);
  --llm-muted: light-dark(#40484c, #bfc8cc);
  --llm-line: light-dark(#d4dce0, #363c40);
  --llm-line-strong: light-dark(#70787c, #8a9296);
  --llm-accent: light-dark(#004659, #91cfea);
  --llm-accent-hover: light-dark(#155e75, #baeaff);
  --llm-on-accent: light-dark(#ffffff, #003545);
  --llm-ok: light-dark(#166534, #86efac);
  --llm-ok-bg: light-dark(#dcfce7, #143320);
  --llm-ok-ink: light-dark(#14532d, #dcfce7);
  --llm-warn: light-dark(#92400e, #fcd34d);
  --llm-warn-bg: light-dark(#fef3c7, #3b2806);
  --llm-bad: light-dark(#ba1a1a, #ffb4ab);
  --llm-bad-bg: light-dark(#ffdad6, #541414);
  --llm-bad-ink: light-dark(#93000a, #ffdad6);
  --llm-on-bad: light-dark(#ffffff, #690005);
  --llm-radius: 12px;
  --llm-shadow: 0 1px 3px rgba(15, 23, 42, .06), 0 8px 24px rgba(15, 23, 42, .04);
  --llm-font: "Commissioner", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --llm-font-display: "Albert Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --llm-font-mono: "Spline Sans Mono", ui-monospace, Menlo, Consolas, monospace;
  display: block;
  width: 100%;
  max-width: 420px;
  min-width: 0;
  color: var(--llm-ink);
  font: 400 15px/1.45 var(--llm-font);
  -webkit-font-smoothing: antialiased;
}
// Spec: CSS light-dark() (the theme attribute sets color-scheme)
:host([theme="auto"]) { color-scheme: light dark; }
:host([theme="light"]) { color-scheme: light; }
:host([theme="dark"]) { color-scheme: dark; }
:host([hidden]) { display: none; }
*, *::before, *::after { box-sizing: border-box; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ico { width: 1.1em; height: 1.1em; flex: none; fill: currentColor; vertical-align: -.18em; }

.panel { background: var(--llm-surface); color: var(--llm-ink); border: 1px solid var(--llm-line); border-radius: var(--llm-radius);
  padding: 20px; display: flex; flex-direction: column; gap: 16px; box-shadow: var(--llm-shadow); }
:host([bare]) .panel { border: 0; padding: 0; box-shadow: none; background: transparent; }
.head { display: flex; flex-direction: column; gap: 6px; }
h2 { margin: 0; font: 700 1.25rem/1.25 var(--llm-font-display); letter-spacing: -.015em; text-wrap: balance; }
.sub { margin: 0; font-size: .875rem; color: var(--llm-muted); }

.status { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; padding: 8px 10px; background: var(--llm-surface-2);
  border: 1px solid var(--llm-line); border-radius: calc(var(--llm-radius) * .67); font-size: .8125rem; color: var(--llm-muted); }
.status .r { display: flex; align-items: flex-start; gap: 8px; line-height: 1.45; }
.status .r > span:last-child { min-width: 0; overflow-wrap: anywhere; }
.status .dot { width: 8px; height: 8px; margin-top: 6px; border-radius: 50%; background: var(--llm-line-strong); flex: none; }
.status[data-state="on"] .dot { background: var(--llm-ok); }
.status[data-state="busy"] .dot { background: var(--llm-warn); }
.status b { color: var(--llm-ink); font-weight: 500; }
.status a { padding-left: 16px; }
.mono { font-family: var(--llm-font-mono); font-size: .78em; font-variant-numeric: tabular-nums; }

a { color: var(--llm-accent); font-weight: 600; font-size: .8125rem; text-decoration: underline; text-underline-offset: 2px; }
a:hover { color: var(--llm-accent-hover); }

button, select, input { font: inherit; color: inherit; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 10px 14px;
  border-radius: calc(var(--llm-radius) * .67); border: 1px solid var(--llm-line-strong); background: var(--llm-surface); color: var(--llm-ink);
  font-size: .875rem; font-weight: 600; line-height: 1.2; cursor: pointer; transition: background-color .12s ease-out, border-color .12s ease-out, color .12s ease-out; }
button:hover:not(:disabled) { background: var(--llm-hover); }
button:disabled { opacity: .55; cursor: not-allowed; }
button.primary { width: 100%; background: var(--llm-accent); border-color: var(--llm-accent); color: var(--llm-on-accent); }
button.primary:hover:not(:disabled) { background: var(--llm-accent-hover); border-color: var(--llm-accent-hover); }
button.danger { background: var(--llm-bad); border-color: var(--llm-bad); color: var(--llm-on-bad); }
button.danger:hover:not(:disabled) { background: var(--llm-bad); filter: brightness(1.08); }
button.danger-outline { background: var(--llm-surface); border-color: var(--llm-bad); color: var(--llm-bad); }
button.danger-outline:hover:not(:disabled) { background: var(--llm-bad-bg); }
button.link { min-height: 32px; padding: 4px 2px; border: 0; background: none; color: var(--llm-accent); text-decoration: underline; text-underline-offset: 2px; }
button.link:hover:not(:disabled) { background: none; color: var(--llm-accent-hover); }
:is(button, a, input, select):focus-visible { outline: 2px solid var(--llm-accent); outline-offset: 2px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; }
.row > button { flex: 1 1 auto; }

.notice { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border-radius: calc(var(--llm-radius) * .67);
  border: 1px solid var(--llm-line-strong); background: var(--llm-surface-2); color: var(--llm-ink); font-size: .8125rem; }
.notice .msg { display: flex; gap: 8px; align-items: flex-start; }
.notice .msg .ico { margin-top: 1px; }
.notice b { display: block; font-size: .875rem; margin-bottom: 2px; }
.notice[data-tone="ok"] { background: var(--llm-ok-bg); color: var(--llm-ok-ink); border-color: var(--llm-ok); }
.notice[data-tone="bad"] { background: var(--llm-bad-bg); color: var(--llm-bad-ink); border-color: var(--llm-bad); }
.notice button.retry { align-self: flex-start; }
.notice[data-tone="bad"] button.retry { background: var(--llm-bad); border-color: var(--llm-bad); color: var(--llm-on-bad); }

.tiles { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
/* layout="horizontal": the provider cards side by side, as many as fit, and the panel as
   wide as its container allows. */
:host([layout="horizontal"]) { max-width: none; }
:host([layout="horizontal"]) .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); align-items: start; }
/* "Use my own model": the paste-a-key providers and the visitor's own server. */
.own { display: flex; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--llm-line); border-radius: calc(var(--llm-radius) * .83);
  background: var(--llm-surface-2); }
.own-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.own-t { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.own h3 { margin: 0; font: 700 1rem/1.3 var(--llm-font-display); }
.own-toggle { flex: none; border-radius: 999px; padding: 8px 16px; font-size: .8125rem; font-weight: 600; }
.own .tiles[hidden] { display: none; }
label.field .opt { font-weight: 400; color: var(--llm-muted); }
.tile { container-type: inline-size; background: var(--llm-surface); border: 1px solid var(--llm-line); border-radius: calc(var(--llm-radius) * .83);
  padding: 14px; display: flex; flex-direction: column; gap: 12px; transition: border-color .12s ease-out; }
.tile.on { border-color: var(--llm-accent); }
.tile.off { background: var(--llm-surface-2); }
.tile .r1 { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.tile .who { display: flex; align-items: flex-start; gap: 10px; min-width: 0; flex: 1; }
.mark { width: 38px; height: 38px; border-radius: calc(var(--llm-radius) * .67); flex: none; display: inline-flex; align-items: center; justify-content: center;
  background: var(--llm-surface-2); border: 1px solid var(--llm-line); color: var(--llm-ink); font: 700 .875rem/1 var(--llm-font-display); }
.mark.icon { background: #fff; padding: 6px; box-sizing: border-box; }
.mark.icon img { width: 100%; height: 100%; object-fit: contain; display: block; }
.tile .nm { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.tile .n { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0; font: 700 1rem/1.3 var(--llm-font-display); }
.tile .by { margin: 0; font-size: .78125rem; color: var(--llm-muted); }
.tile .fact { margin: 2px 0 0; font-size: .8125rem; color: var(--llm-ink); }
.badge { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; font: 600 .75rem/1.4 var(--llm-font); }
.badge.ok { background: var(--llm-ok-bg); color: var(--llm-ok-ink); }
.badge.accent { background: var(--llm-accent); color: var(--llm-on-accent); }
.badge.neutral { background: var(--llm-surface-2); color: var(--llm-muted); border: 1px solid var(--llm-line); }
.why { margin: 0; padding: 8px 10px; border-radius: calc(var(--llm-radius) * .58); background: var(--llm-surface); border: 1px solid var(--llm-line);
  font-size: .8125rem; color: var(--llm-muted); }

.regions { display: inline-flex; align-self: flex-start; padding: 3px; gap: 3px; border-radius: calc(var(--llm-radius) * .67);
  background: var(--llm-surface-2); border: 1px solid var(--llm-line); }
.regions button { min-height: 44px; padding: 6px 12px; border: 0; border-radius: calc(var(--llm-radius) * .5); background: transparent; color: var(--llm-muted); font-size: .8125rem; }
.regions button:hover:not(:disabled) { background: transparent; color: var(--llm-ink); }
.regions button[aria-pressed="true"], .regions button[aria-pressed="true"]:hover:not(:disabled) { background: var(--llm-surface); color: var(--llm-ink); box-shadow: 0 1px 2px rgba(0,0,0,.08); }

.limits, .keybox { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 12px; min-width: 0; background: var(--llm-surface-2);
  border: 1px solid var(--llm-line); border-radius: calc(var(--llm-radius) * .67); }
.limits legend { float: left; width: 100%; padding: 0; margin-bottom: 2px; font-size: .78125rem; font-weight: 700; color: var(--llm-muted); }
.grid { display: grid; grid-template-columns: 1fr; gap: 10px; }
@container (min-width: 300px) { .grid.two { grid-template-columns: 1fr 1fr; } }
label.field { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: .78125rem; font-weight: 600; color: var(--llm-ink); }
input.num, input.key, select { width: 100%; min-height: 44px; padding: 8px 10px; border-radius: calc(var(--llm-radius) * .58);
  border: 1px solid var(--llm-line-strong); background: var(--llm-surface); color: var(--llm-ink); font-size: .875rem; font-weight: 400; }
input.key { font-family: var(--llm-font-mono); font-size: .8125rem; }
.sel { position: relative; display: block; }
select { appearance: none; padding-right: 36px; cursor: pointer; }
.sel .ico { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); pointer-events: none; color: var(--llm-muted); }
.note { margin: 0; font-size: .78125rem; color: var(--llm-muted); }

.wait { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: calc(var(--llm-radius) * .67);
  background: var(--llm-surface-2); border: 1px solid var(--llm-line); font-size: .84375rem; }
.wait p { margin: 0; }
.more { display: flex; flex-direction: column; gap: 12px; padding-top: 8px; border-top: 1px solid var(--llm-line); }
.more .lim { margin: 0; font-size: .84375rem; font-weight: 500; font-variant-numeric: tabular-nums; }
.result { display: flex; align-items: center; gap: 8px; margin: 0; padding: 8px 10px; border-radius: calc(var(--llm-radius) * .58); font-size: .8125rem; font-weight: 500; }
.result[hidden] { display: none; }
.result[data-state="ok"] { background: var(--llm-ok-bg); color: var(--llm-ok-ink); }
.result[data-state="bad"] { background: var(--llm-bad-bg); color: var(--llm-bad-ink); }
.result[data-state="busy"] { background: var(--llm-surface-2); color: var(--llm-muted); }
.spin { width: 16px; height: 16px; border-radius: 50%; border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor; animation: s .8s linear infinite; flex: none; }
@keyframes s { to { transform: rotate(360deg); } }

.saved { display: flex; flex-direction: column; gap: 10px; padding-top: 12px; border-top: 1px solid var(--llm-line); }
.saved h3 { margin: 0; font: 700 .875rem/1.3 var(--llm-font-display); }
.saved ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.item { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: calc(var(--llm-radius) * .67);
  border: 1px solid var(--llm-line); background: var(--llm-surface-2); }
.item .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.item .n { font-weight: 700; font-size: .875rem; }
.item .s { font-size: .78125rem; color: var(--llm-muted); overflow-wrap: anywhere; }
.empty { margin: 0; font-size: .78125rem; color: var(--llm-muted); }
.confirm { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: calc(var(--llm-radius) * .67);
  border: 1px solid var(--llm-bad); background: var(--llm-bad-bg); color: var(--llm-bad-ink); }
.confirm p { margin: 0; font-size: .84375rem; font-weight: 600; }
.foot { padding-top: 10px; border-top: 1px solid var(--llm-line); font-size: .78125rem; color: var(--llm-muted); }
.foot p { margin: 0; }
::slotted(*) { display: block; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: 0ms !important; animation-duration: 0ms !important; } .spin { animation: none; } }
`;

let sheet = null;
/** One shared constructed stylesheet for every instance (null where unsupported). */
export function sharedSheet() {
  if (sheet !== null) return sheet || null;
  try {
    // Spec: Constructable stylesheets
    sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
  } catch {
    sheet = false;
  }
  return sheet || null;
}
