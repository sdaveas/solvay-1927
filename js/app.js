// Core: photo, face hotspots, hover tooltip, detail dialog, narration.
// Feature modules (graph, timeline, tours...) import the API exported at the bottom.
import { PEOPLE } from "../data/people.js";

// 2000px copy of the Commons original (Couprie, 1927). Rights: see README before publishing.
export const IMG = "assets/solvay-1927.jpg";
export const W = 3000, H = 2171; // original pixel size; face boxes are in these units
export const CONFERENCE_DATE = "1927-10-24";

export const people = PEOPLE;
export const byId = Object.fromEntries(PEOPLE.map(p => [p.id, p]));

const $ = id => document.getElementById(id);
const stage = $("stage"), tip = $("tip"), dlg = $("detail");
const spots = {};

export function ageAt(born, on = CONFERENCE_DATE) {
  const b = new Date(born), d = new Date(on);
  let a = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) a--;
  return a;
}
const years = p => `${p.born.slice(0, 4)}–${p.died.slice(0, 4)}`;
const meta = p => `${p.from} · ${years(p)} · age ${ageAt(p.born)} in 1927`;

// CSS background that shows exactly one face box, scaled to the element's width.
export function cropStyle([x, y, w, h]) {
  return {
    backgroundImage: `url("${IMG}")`,
    backgroundSize: `${(W / w) * 100}% auto`,
    backgroundPosition: `${(x / (W - w)) * 100}% ${(y / (H - h)) * 100}%`,
    aspectRatio: `${w} / ${h}`,
  };
}
const cropVar = ([x, y, w, h]) =>
  `url("${IMG}") ${(x / (W - w)) * 100}% ${(y / (H - h)) * 100}% / ${(W / w) * 100}% auto`;

// Face centre in % of the stage, for modules that draw on top of the photo.
export function faceCenter(id) {
  const [x, y, w, h] = byId[id].box;
  return { x: ((x + w / 2) / W) * 100, y: ((y + h / 2) / H) * 100 };
}

// ── Highlight & lenses (public) ──────────────────────────
let pinned = null; // ids highlighted by a module (tour, graph); hover falls back to these
export function highlight(ids, dim = true) {
  const set = new Set(ids || []);
  stage.classList.toggle("dim", set.size > 0 && dim);
  for (const [id, el] of Object.entries(spots)) el.classList.toggle("lit", set.has(id));
}
export function pin(ids) { pinned = ids; highlight(ids); }

// fn(person) -> { color?, label? } | null. Pass null to clear.
export function setLens(fn) {
  for (const p of PEOPLE) {
    const el = spots[p.id], r = fn ? fn(p) : null;
    el.style.removeProperty("--tint");
    el.querySelector(".label")?.remove();
    if (r?.color) el.style.setProperty("--tint", r.color);
    if (r?.label != null) el.insertAdjacentHTML("beforeend", `<span class="label">${r.label}</span>`);
  }
}

// Adds a toggle button to the toolbar; onToggle(active) runs on every change.
// Tools sharing a group are exclusive: turning one on turns the others off first.
const tools = [];
export function addTool(label, onToggle, group = null) {
  const b = document.createElement("button");
  const t = { b, group, set(on) { b.setAttribute("aria-pressed", String(on)); onToggle(on, b); } };
  b.textContent = label;
  b.setAttribute("aria-pressed", "false");
  b.onclick = () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    if (on && group) tools.filter(o => o !== t && o.group === group && o.b.getAttribute("aria-pressed") === "true").forEach(o => o.set(false));
    t.set(on);
  };
  tools.push(t);
  $("tools").append(b);
  return b;
}

// While set, clicking a face calls fn(id) instead of opening the detail view (used by the quiz).
let clickHandler = null;
export function setClickHandler(fn) { clickHandler = fn; }

export { stage };

// Inserts a module's panel directly below the photo and the preview card (outside the mobile scroller, so sticky positioning still works).
export function belowPhoto(el) { tip.after(el); }

// ── Hotspots & tooltip ───────────────────────────────────
$("photo").src = IMG;
const scroller = stage.parentElement; // on phones the photo is wider than the screen; start at the centre (Einstein, Lorentz)
requestAnimationFrame(() => { scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2; });
for (const p of PEOPLE) {
  const [x, y, w, h] = p.box;
  const b = document.createElement("button");
  b.className = "spot";
  b.dataset.id = p.id;
  b.setAttribute("aria-label", `${p.name}: ${p.tagline}`);
  Object.assign(b.style, { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` });
  b.style.setProperty("--crop", cropVar(p.box));
  spots[p.id] = b;
  stage.append(b);
}

const chips = p => (p.nobel || []).map(n => `<span class="chip">Nobel · ${n}</span>`).join("");

// Docked: the tooltip sits in a top corner of the photo (sky and building, no faces) instead of following the pointer.
// Used while lines are drawn on the photo, so the card never covers them.
let docked = false, tipFor = null, tipTouch = false;
export function dockTip(on) { docked = on; tip.classList.toggle("docked", on); }

function showTip(p, x, y, touch = false) {
  tipTouch = touch;
  tipFor = p;
  // On touch the card holds a button, so it is a small dialog rather than a plain tooltip.
  tip.setAttribute("role", touch ? "dialog" : "tooltip");
  if (touch) tip.setAttribute("aria-label", p.name); else tip.removeAttribute("aria-label");
  tip.innerHTML = `
    <div class="row"><div class="portrait"></div>
      <div><h4>${p.name}</h4><p class="meta">${meta(p)}</p></div></div>
    <p class="tagline">${p.tagline}</p>
    <div class="chips">${chips(p)}</div>
    <p>${p.hook}</p>
    ${touch
      ? `<button class="tip-go" type="button">Full story →</button>`
      : `<p class="hint">Click for the full story</p>`}`;
  tip.querySelector(".tip-go")?.addEventListener("click", () => openDetail(tipFor.id));
  Object.assign(tip.querySelector(".portrait").style, cropStyle(p.box));
  tip.hidden = false;
  moveTip(x, y);
  if (touch) { revealPeek(); setTapLabel(p.id); } // scroll the card into view, and name the face on the photo
  else clearTapLabel();
  // Phones: ring the tapped face but keep the photo at full brightness — a darkened photo makes it hard to see what you picked.
  if (!docked) highlight([p.id], !touch);
}
// Scrolls just enough that the card under the photo is visible. No-op when it already is.
function revealPeek() {
  const r = tip.getBoundingClientRect();
  if (r.bottom <= innerHeight - 8) return;
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollBy({ top: r.bottom - innerHeight + 16, behavior: smooth ? "smooth" : "auto" });
}
// The card sits below the picture, so the photo itself says who was tapped.
let tapLabel = null;
function setTapLabel(id) {
  clearTapLabel();
  const [, y, , h] = byId[id].box;
  tapLabel = document.createElement("span");
  tapLabel.className = "tap-label";
  tapLabel.textContent = byId[id].name;
  // Bottom row: the label would be clipped by the photo edge. Also flip when a lens label already sits under the face.
  if ((y + h) / H > 0.8 || spots[id].querySelector(".label")) tapLabel.classList.add("flip");
  spots[id].append(tapLabel);
}
function clearTapLabel() { tapLabel?.remove(); tapLabel = null; }
function moveTip(x, y) {
  tip.classList.toggle("peek", tipTouch); // phones: the card lives in the page flow under the photo, so nothing covers a face
  if (tipTouch) {
    tip.style.left = tip.style.top = tip.style.right = tip.style.bottom = tip.style.width = "";
    return;
  }
  const r = tip.getBoundingClientRect(), pad = 18;
  if (docked) { // corner opposite the hovered face
    const s = stage.getBoundingClientRect(), right = faceCenter(tipFor.id).x < 50;
    const left = right ? s.right - r.width - 12 : s.left + 12;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, left))}px`; // the photo scrolls on phones
    tip.style.top = `${Math.max(8, s.top + 12)}px`;
    return;
  }
  const left = x + pad + r.width > innerWidth ? x - pad - r.width : x + pad;
  const top = Math.min(y + pad, innerHeight - r.height - 8);
  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${Math.max(8, top)}px`;
}
function hideTip() { tip.hidden = true; tapId = null; clearTapLabel(); highlight(pinned); }

// Hover is the desktop preview. A touch has no hover, so the first tap previews and the second opens the story.
let tapId = null, tapType = "mouse";
stage.addEventListener("pointerdown", e => { tapType = e.pointerType; });
stage.addEventListener("pointerover", e => {
  const el = e.target.closest(".spot");
  if (el && e.pointerType === "mouse") showTip(byId[el.dataset.id], e.clientX, e.clientY);
});
stage.addEventListener("pointermove", e => { if (!tip.hidden) moveTip(e.clientX, e.clientY); });
stage.addEventListener("pointerout", e => { // touch pointers leave as soon as the finger lifts, so only the mouse dismisses
  if (e.pointerType === "mouse" && e.target.closest(".spot") && !e.relatedTarget?.closest?.(".spot")) hideTip();
});
stage.addEventListener("focusin", e => {
  const el = e.target.closest(".spot");
  if (!el?.matches(":focus-visible")) return; // touch taps focus a face too; the click below shows the card instead
  const r = el.getBoundingClientRect();
  showTip(byId[el.dataset.id], r.right, r.top);
});
stage.addEventListener("focusout", e => {
  if (tip.contains(e.relatedTarget)) return; // focus moved to the card's Full story button
  hideTip();
});
stage.addEventListener("click", e => {
  const el = e.target.closest(".spot");
  if (!el) return;
  const id = el.dataset.id;
  if (clickHandler) return clickHandler(id); // quiz: one tap answers
  if (tapType !== "mouse" && e.detail !== 0 && tapId !== id) { // touch: first tap previews, like a hover
    tapId = id;
    const r = el.getBoundingClientRect();
    return showTip(byId[id], r.right, r.bottom, true);
  }
  tapId = null;
  openDetail(id);
});
// Tapping anywhere else dismisses the touch preview. The card is tappable, so taps inside it are ignored.
document.addEventListener("click", e => {
  if (tapId && !e.target.closest?.(".spot, #tip")) { tapId = null; hideTip(); }
});

// ── Detail dialog & narration ────────────────────────────
let current = null;

export function openDetail(id) {
  const p = byId[id];
  current = id;
  stopNarration();
  hideTip();
  Object.assign($("d-portrait").style, cropStyle(p.box));
  $("d-name").textContent = p.name;
  $("d-meta").textContent = meta(p);
  $("d-tagline").textContent = p.tagline;
  $("d-nobel").innerHTML = chips(p);
  $("d-story").innerHTML = p.story.map(t => `<p>${t}</p>`).join("");
  $("d-contrib").innerHTML = p.contributions.map(t => `<li>${t}</li>`).join("");
  $("d-awards").innerHTML = (p.awards.length ? p.awards : ["No major prizes; his name lives on in physics instead."])
    .map(t => `<li>${t}</li>`).join("");
  $("d-legacy").textContent = p.legacy;
  $("d-extra").replaceChildren(); // modules refill this on "person:open"
  if (!dlg.open) dlg.showModal();
  pushStory(id); // gives the back gesture/button one step to undo, so it closes the story instead of leaving the site
  dlg.scrollTop = 0;
  dlg.querySelector(".d-body").scrollTop = 0; // on phones the story scrolls inside the dialog, not the dialog itself
  document.dispatchEvent(new CustomEvent("person:open", { detail: { id } }));
}

// ── Back gesture closes the story ────────────────────────
// Opening a person pushes one history entry; closing pops it. Prev/Next replace that entry, so back never walks the story.
let storyPushed = false, closedByBack = false;
function pushStory(id) {
  if (storyPushed) return history.replaceState({ person: id }, "");
  history.pushState({ person: id }, "");
  storyPushed = true;
}
addEventListener("popstate", () => {
  if (!dlg.open) return;
  closedByBack = true;
  dlg.close(); // the "close" handler below then skips its own history.back()
});

function step(delta) {
  const i = PEOPLE.findIndex(p => p.id === current);
  openDetail(PEOPLE[(i + delta + PEOPLE.length) % PEOPLE.length].id);
}
$("d-prev").onclick = () => step(-1);
$("d-next").onclick = () => step(1);
dlg.querySelector("[data-close]").onclick = () => dlg.close();
dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); }); // backdrop click
dlg.addEventListener("close", () => {
  stopNarration();
  if (storyPushed && !closedByBack) history.back(); // closing with × or Esc also undoes the entry we pushed
  storyPushed = false;
  closedByBack = false;
});
dlg.addEventListener("keydown", e => {
  if (e.target.closest("input, select, textarea, [role=tablist]")) return; // sliders and diagram tabs own their arrow keys
  if (e.key === "ArrowRight") step(1);
  if (e.key === "ArrowLeft") step(-1);
});

const narrateBtn = $("d-narrate");
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter(v => v.lang.startsWith("en"));
  return vs.find(v => /Premium|Enhanced|Natural/.test(v.name)) || vs.find(v => v.localService) || vs[0];
}
function stopNarration() {
  speechSynthesis.cancel();
  narrateBtn.textContent = "▶ Narrate";
  dlg.querySelectorAll(".speaking").forEach(el => el.classList.remove("speaking"));
}
narrateBtn.onclick = () => {
  if (speechSynthesis.speaking) return stopNarration();
  const els = [...$("d-story").children, $("d-legacy")];
  const voice = pickVoice();
  els.forEach((el, i) => {
    const u = new SpeechSynthesisUtterance(el.textContent);
    u.voice = voice;
    u.rate = 0.95;
    u.onstart = () => { els.forEach(e => e.classList.remove("speaking")); el.classList.add("speaking"); };
    if (i === els.length - 1) u.onend = stopNarration;
    speechSynthesis.speak(u);
  });
  narrateBtn.textContent = "■ Stop";
};
