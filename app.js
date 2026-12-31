import {Shop, Problem, LANES, KINDS} from "./shop.js";
const $ = i => document.getElementById(i), say = t => { $("say").textContent = t; };
// el("p.soft", "text", child…): text always goes in as text, never as markup
const el = (tag, ...kids) => { const [t, ...c] = tag.split("."), e = document.createElement(t); if (c.length) e.className = c.join(" "); e.append(...kids.filter(k => k != null && k !== "")); return e; };
const time = v => new Date(v).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}), num = n => Number(n).toLocaleString(), money = n => "$" + Number(n).toFixed(2);
const keep = { get: k => { try { return JSON.parse(localStorage.getItem("mt-" + k)); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem("mt-" + k) : localStorage.setItem("mt-" + k, JSON.stringify(v)); return true; } catch { return false; } } };
// the same app on a phone and on a computer: only the layout (app.css) and a few words differ
const PC = matchMedia("(hover: hover) and (pointer: fine)").matches, TAP = PC ? "Click" : "Tap", HERE = PC ? "computer" : "phone";
let shop = null, now = {missing: []}, checked = 0, loading = null, shown = "", tab = "designs";
const badge = n => { try { (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch(() => {}); } catch {} };   // how many designs wait, on the taskbar icon
const pics = {}, drafts = keep.get("drafts") || {}, log = keep.get("log") || [];

async function act(what, run) {
  say("Working…");
  let note, ok = true; try { note = await run(); } catch (e) { ok = false; note = e instanceof Problem ? e.message : "Something went wrong. Nothing more was sent."; }
  say(note); log.unshift({what, note, ok, at: Date.now()}); log.length = Math.min(log.length, 20); keep.set("log", log); return ok;
}
// two taps for anything that changes the shop
function sure(b, ask, go) {
  const was = b.textContent; let t = 0;
  b.onclick = async () => {
    if (!t) { b.textContent = ask; t = setTimeout(() => { t = 0; b.textContent = was; }, 5000); return; }
    clearTimeout(t); t = 0; b.disabled = true; b.textContent = "Working…"; await go(); await load(true); b.disabled = false; b.textContent = was;
  };
  return b;
}
async function picture(path, spot, alt) {
  try {
    pics[path] ||= URL.createObjectURL(new Blob([await shop.picture(path)], {type: "image/jpeg"}));
    const i = el("img"); i.alt = alt; i.src = pics[path]; await i.decode(); if (PC && spot.closest("article")) { i.tabIndex = 0; i.setAttribute("role", "button"); i.title = "See it larger"; i.onclick = () => zoom(i); i.onkeydown = e => { if (e.key === "Enter") zoom(i); }; } spot.replaceWith(i);
  } catch { spot.textContent = `Couldn't load the picture. ${TAP} to try again.`; spot.onclick = () => { spot.onclick = null; delete pics[path]; spot.textContent = "Loading picture"; picture(path, spot, alt); }; }
}
function card(d) {
  const a = el("article"), main = d.pics.find(p => p[0] === "mockup") || d.pics[0], words = d.words !== "(no words)";
  if (main) { const w = el("div.wait", "Loading picture"); a.append(w); picture(main[1], w, d.title); }
  a.append(el("h3", words ? d.words : d.title), words ? el("p.soft", d.title) : "", el("p.small.soft", [d.kind, d.price, d.quality].filter(Boolean).join(" · ")));
  if (d.fix) a.append(el("p.note", "You asked: " + d.fix));
  if (d.answer) a.append(el("p.note", "Claude: " + d.answer));
  if (d.choice) a.append(el("p.note", "On hold"));
  const acts = el("div.acts"), name = words ? d.words : d.title, fix = el("button", "Fix this"), no = el("button", "Reject"), yes = el("button.go.wide", "Approve");
  sure(yes, `${TAP} again to list it${d.price ? " at " + d.price : ""}`, () => act("Approve " + name, () => shop.decide(d, "Approve")));
  sure(no, TAP + " again to reject", () => act("Reject " + name, () => shop.decide(d, "Reject")));
  fix.onclick = () => {
    const w = el("div.wide"), t = el("textarea"), go = el("button.go", "Send note"); t.placeholder = "What should change?"; t.setAttribute("aria-label", "What should change?"); t.value = drafts[d.slug] || "";
    t.oninput = () => { drafts[d.slug] = t.value; keep.set("drafts", drafts); }; go.style.cssText = "width:100%;margin-top:8px";
    go.onclick = async () => { if (!t.value.trim()) return t.focus(); go.disabled = true; if (await act("Fix " + name, () => shop.fix(d, t.value))) { delete drafts[d.slug]; keep.set("drafts", drafts); w.remove(); await load(true); } else go.disabled = false; };
    w.append(t, go); fix.disabled = true; acts.append(w); t.focus();
  };
  acts.append(yes, fix, no); a.append(acts);
  const more = d.pics.filter(p => p !== main);
  if (more.length) { const s = el("details", el("summary", d.kind === "Mug" ? "The art by itself" : "Close-ups at full print size")); s.style.marginTop = "14px"; s.ontoggle = () => { if (s.open && s.children.length === 1) for (const p of more) { const w = el("div.wait", "Loading picture"); w.style.marginTop = "10px"; s.append(w); picture(p[1], w, (d.kind === "Mug" ? "Art of " : "Close-ups of ") + d.title); } }; a.append(s); }
  return a;
}
const link = (t, u, main) => { const a = el("a.btn" + (main ? ".go" : ""), t); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
const onAmazon = (l, t = "See it on Amazon", main = true) => l.asin ? link(t, "https://www.amazon.com/dp/" + l.asin, main) : "", onStore = (l, t = "See it in your store") => l.onShopify && cat?.store ? link(t, `${cat.store}/search?type=product&q=${encodeURIComponent(l.full.split(" ").slice(0, 12).join(" "))}`) : "";
// an approved design: Listing now, then Live with a link to each store
function sold(d) {
  const s = d.state, live = s.shopify && s.amazon, pic = el("div.thumb" + (d.kind === "Mug" ? ".left" : "")), main = d.pics.find(p => p[0] === "mockup") || d.pics[0], name = d.words === "(no words)" ? d.title : d.words, links = el("div.links");
  if (main) picture(main[1], pic.appendChild(el("div.wait", "")), "");
  const say = s.stopped ? ["Stopped", "The trademark check held it, so it isn't for sale.", "off"] : live ? ["Live", "On Amazon and Shopify", "on"] : s.slow ? ["Not finished", "This is taking longer than it should. Ask Claude to look at it.", "off"] : s.shopify || s.amazon ? ["Listing now", `On ${s.shopify ? "Shopify" : "Amazon"}. ${s.shopify ? "Amazon" : "Shopify"} is next.`, "busy"] : ["Listing now", "Shopify and Amazon, usually within 10 minutes.", "busy"];
  if (s.shopify || s.amazon) shop.found(d).then(l => { cat ||= shop.cat; if (!l) return links.append(el("p.small.soft", "Store links show up here soon.")); const am = onAmazon(l, "Amazon", false); links.append(...[am, onStore(l, "Shopify")].filter(Boolean)); if (s.amazon && !am) links.append(el("p.small.soft", "Amazon is still making its page. The link shows up here.")); }).catch(() => links.append(el("p.small.soft", "Couldn't load the store links.")));
  return el("div.sold", pic, el("div", el("b", name), el("p." + say[2], say[0]), el("p.small.soft", say[1]), links));
}
// the daily trend report: ideas first, then what they are based on
const TYPE = {improve: "Improve", expand: "Expand", new: "Try something new"}, SIGN = {strong: "Strong sign", some: "Good sign", early: "Early sign"}, WHAT = {item: "Selling now", product: "Products", subject: "Subjects", style: "Styles", font: "Fonts", colour: "Colors", saying: "Sayings", price: "Prices"};
let planned = "";
const told = id => { for (const t of now.threads || []) { const m = t.talk[0].text.match(/^(Do this|Not this one) from the plan \((.{12})\)/); if (m && m[2] === id) return m[1] === "Do this" ? {yes: true, state: t.state} : {yes: false}; } return null; };
function idea(p) {
  const a = el("article", el("p.kind", TYPE[p.type] || ""), el("h3", p.title), el("p", p.why)), more = el("details", el("summary", "What Claude would do"), el("p", p.steps), el("p.small.soft", "How we know it worked: " + p.measure), el("p.small.soft", "Cost: " + p.cost)), said = told(p.id);
  a.append(more);
  if (said) a.append(el("p.note", !said.yes ? "You said no to this one." : said.state === "answered" || said.state === "done" ? "You said yes. Claude answered in the Claude tab." : said.state === "working" ? "You said yes. Claude is on it now." : "You said yes. Claude starts when your PC is on."));
  else { const acts = el("div.acts"), yes = el("button.go", "Do this"), no = el("button", "Not this one"); sure(yes, TAP + " again to start it", () => act("Do: " + p.title, () => shop.reply(p, true))); sure(no, TAP + " again to skip it", () => act("Skip: " + p.title, () => shop.reply(p, false))); acts.append(yes, no); a.append(acts); }
  return a;
}
function drawPlan() {
  const d = now.plan, key = d ? JSON.stringify([d, d.plan.map(p => told(p.id))]) : ""; if (key === planned) return; planned = key;
  if (!d) return $("plan").replaceChildren();
  const old = [...$("plan").querySelectorAll("details")].map(x => x.open), trend = t => el("div.trend", el("b", t.name), el("p.small." + (t.strength === "strong" ? "on" : "soft"), SIGN[t.strength] || ""), el("p", t.why), el("p.small.soft", "Seen on ", ...t.sources.flatMap((s, i) => { const a = /^https:\/\//.test(s.url || "") ? el("a", s.site) : s.site; if (a.tagName) { a.href = s.url; a.target = "_blank"; a.rel = "noopener noreferrer"; } return [i ? ", " : "", a, s.note ? ` (${s.note})` : ""]; })));
  const kinds = Object.keys(WHAT).filter(k => d.trends.some(t => t.kind === k)), [y, m, n] = d.date.split("-");
  $("plan").replaceChildren(el("h2", "Plan for " + new Date(y, m - 1, n).toLocaleDateString([], {weekday: "long", month: "long", day: "numeric"})), el("p.lead", d.headline), el("div.ideas", ...d.plan.map(idea)),
    el("details.trends", el("summary", `What's selling and trending (${d.trends.length})`), el("div.trendlist", ...kinds.map(k => el("div.group", el("h2", WHAT[k]), ...d.trends.filter(t => t.kind === k).map(trend)))), d.honest ? el("p.note", "Not certain: " + d.honest) : ""));
  [...$("plan").querySelectorAll("details")].forEach((x, i) => { x.open = !!old[i]; });
}
// sent back with a note: off the list until the new version is drawn
function mending(d) {
  const pic = el("div.thumb" + (d.kind === "Mug" ? ".left" : "")), main = d.pics.find(p => p[0] === "mockup") || d.pics[0], name = d.words === "(no words)" ? d.title : d.words, back = el("button", "Put it back");
  if (main) picture(main[1], pic.appendChild(el("div.wait", "")), "");
  sure(back, TAP + " again to put it back", () => act("Put back " + name, () => shop.unfix(d)));
  return el("div.sold", pic, el("div", el("b", name), el("p.busy", "Being fixed"), el("p.small.soft", "You asked: " + d.fix), el("div.links", back)));
}
function fixing(list) {   // out of the way: one line at the bottom until the new versions are drawn
  const d = el("details.mend", el("summary", `${list.length} being fixed`)); d.open = !!$("designs").querySelector(".mend")?.open;
  d.append(el("p.small.soft", "Claude redraws these while your PC and its Claude app are on. Each new version goes to the top of this list."), ...list.map(mending)); return d;
}
function older(list) { const b = el("button", `Show ${list.length} more`); b.style.cssText = "width:100%;margin-top:14px"; b.onclick = () => b.replaceWith(...list.map(sold)); return b; }
const row = (a, b, cls = "") => el("div.row" + cls, el("b", a), el("span", b));
function draw() {
  const n = now, key = JSON.stringify([n.designs, n.missing.includes("designs")]);
  if ((n.designs || n.missing.includes("designs")) && key !== shown && !$("designs").querySelector("textarea")) {   // never redraw under a note being typed
    shown = key; const all = n.designs || [], list = all.filter(d => !d.state && !d.fixing), mend = all.filter(d => d.fixing), done = all.filter(d => d.state).sort((a, b) => (a.state.shopify && a.state.amazon) - (b.state.shopify && b.state.amazon) || b.state.day.localeCompare(a.state.day)), open = list.length;
    $("t1").textContent = open > 99 ? "99+" : open; $("t1").hidden = !open; badge(open); $("t1").parentElement.setAttribute("aria-label", open ? `Designs, ${open} waiting` : "Designs");
    $("designs").replaceChildren(...(list.length ? list.map(card) : [el("div.empty", ...(n.designs ? [el("b", "Nothing waiting for you"), el("p.soft", "New designs show up here with Approve, Fix this and Reject.")] : [el("b", "Couldn't read the designs"), el("p.soft", TAP + " Refresh to try again.")]))]), ...(done.length ? [el("h2", "Approved"), ...done.slice(0, 8).map(sold), ...(done.length > 8 ? [older(done.slice(8))] : [])] : []), ...(mend.length ? [fixing(mend)] : []));
  }
  else if (!n.designs && !$("designs").children.length) $("designs").replaceChildren(el("p.soft", "Getting your designs…"));   // never a blank page
  drawPlan(); const out = [], count = (name, x) => { const i = el("i"); i.style.width = Math.min(100, 100 * x.today / x.goal) + "%"; return el("div.count", el("div", el("b", name), el("p", el("strong", num(x.today)), el("span.soft", " of " + num(x.goal)))), el("div.bar", i)); };
  if (n.lanes) {
    const o = x => `${x.orders} · ${money(x.sales)}`, used = x => `${num(x[0])} of ${num(x[1])} used`;
    out.push(el("h2", "Listed today"), count("White mugs", n.lanes.white), count("Black mug sayings", n.lanes.black), row("Blankets", num(n.blankets)), el("h2", "Orders, both stores"), row("Today", o(n.orders.today)), row("Last 7 days", o(n.orders.week)), el("h2", "Room left"), row("Amazon this week", used(n.week)), row("Shopify", used(n.shopify)));
  }
  if (n.trouble?.length || n.dogs?.length) out.push(el("h2", "Needs a look"), ...n.dogs.map(t => row(t.text, "", ".bad")), ...n.trouble.map(t => row(t.name + " stopped with a problem", time(t.at), ".bad")));
  if (n.running) out.push(el("h2", "Running now"), ...(n.running.length ? n.running.map(r => row(r.name, r.waiting ? "in line" : "since " + time(r.since))) : [el("p.soft", "Nothing right now.")]));
  if (n.next?.length) out.push(el("h2", "Coming up"), ...n.next.map(x => row(x.name, time(x.at))));
  if (n.missing.length) out.push(el("p.note", "Couldn't read: " + n.missing.join(", ") + "."));
  $("today").replaceChildren(...out.reduce((g, x) => { if (x.tagName === "H2" || !g.length) g.push(el("div.group")); g.at(-1).append(x); return g; }, [])); drawTalk();
  if (n.lanes) $("lanes").replaceChildren(...Object.entries(LANES).map(([lane, [name]]) => { const on = n.lanes[lane].on, b = el("button", on ? "Pause" : "Start");
    sure(b, on ? TAP + " again to pause" : TAP + " again to start", () => act((on ? "Pause " : "Start ") + name.toLowerCase(), () => shop.turn(lane, !on))); return el("div.row", el("div", el("b", name), el("p" + (on ? ".on" : ".off"), on ? "On" : "Paused")), b); }));
  $("log").replaceChildren(...(log.length ? log.slice(0, 8).map(l => el("div.row" + (l.ok ? "" : ".bad"), el("div", el("b", l.what), el("p.small.soft", l.note)), el("span", time(l.at)))) : [el("p.soft", "Nothing yet.")]));
  fresh();
}
// ---- requests to Claude
let talked = "", replying = 0;
const STATE = {waiting: ["Waiting for your PC", "busy"], working: ["Claude is working on it", "busy"], answered: ["Claude answered", "on"], done: ["Done", "soft"]};
function draftbox(id, hint) { const t = el("textarea"); t.placeholder = hint; t.setAttribute("aria-label", hint); t.value = drafts[id] || ""; t.oninput = () => { drafts[id] = t.value; keep.set("drafts", drafts); }; return t; }
async function sendTalk(id, t, b, what, go) { if (!t.value.trim()) return t.focus(); b.disabled = true; if (await act(what, go)) { delete drafts[id]; keep.set("drafts", drafts); t.value = ""; replying = 0; talked = ""; await load(true); } b.disabled = false; }
function drawTalk() {
  if (!now.threads) return; const key = JSON.stringify([now.threads, replying]); if (key === talked) return; talked = key;
  $("threads").replaceChildren(...[...now.threads].sort((a, b) => b.open - a.open).map(t => {
    const id = "talk-" + t.number, a = el("article.talk", el("p.state." + STATE[t.state][1], STATE[t.state][0]), ...t.talk.map(m => el("div.msg" + (m.claude ? ".claude" : ""), m.text)));
    if (replying === t.number) { const x = draftbox(id, "Your reply"), b = el("button.go", "Send reply"); b.style.cssText = "width:100%;margin-top:8px"; b.onclick = () => sendTalk(id, x, b, "Reply to Claude", () => shop.more(t.number, x.value)); a.append(x, b); setTimeout(() => x.focus()); return a; }
    const r = el("button", t.state === "done" ? "Ask about this again" : t.state === "waiting" ? "Add something" : "Reply"), acts = el("div.acts", r); r.onclick = () => { replying = t.number; drawTalk(); };
    if (t.state !== "done") { const x = el("button", t.state === "answered" ? "Done with this" : "Cancel"); if (t.state === "answered") x.onclick = async () => { x.disabled = true; await act("Finished a request", async () => { await shop.drop(t.number); return "Moved to done."; }); await load(true); }; else sure(x, TAP + " again to cancel", () => act("Cancelled a request", () => shop.drop(t.number))); acts.append(x); }
    a.append(acts); return a;
  }));
}
{ const t = draftbox("ask", "What do you need? For example: make 5 black mugs about fishing."), b = el("button.go", "Send to Claude"); b.style.cssText = "width:100%;margin-top:8px"; b.onclick = () => sendTalk("ask", t, b, "Asked Claude", () => shop.ask(t.value)); $("askbox").append(t, b); }
// ---- phone alerts
const canAlert = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const sub = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
const phoneId = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.endpoint)))].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
async function alertsOn() {
  if (await Notification.requestPermission() !== "granted") throw new Problem(`Your ${HERE} is blocking alerts for this app. Allow notifications for MugsnTees in your ${PC ? "browser" : "phone"}'s settings, then try again.`);
  const key = await shop.alertKey(), raw = Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0)), push = (await navigator.serviceWorker.ready).pushManager; let s = await push.getSubscription();
  if (s && String(new Uint8Array(s.options.applicationServerKey || [])) !== String(raw)) { await s.unsubscribe(); s = null; }
  try { s ||= await push.subscribe({userVisibleOnly: true, applicationServerKey: raw}); } catch { throw new Problem(`Your ${HERE} couldn't turn on alerts. Check your connection and try again.`); }
  const j = s.toJSON(); try { await shop.addPhone(await phoneId(s), {endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, added: new Date().toISOString().slice(0, 10)}); } catch (e) { await s.unsubscribe(); throw e; }
  return "Alerts are on. A first one arrives in a few minutes so you know it works.";
}
async function alertsOff() { const s = await sub(); if (s) { await shop.dropPhone(await phoneId(s)); await s.unsubscribe(); } return `Alerts are off for this ${HERE}.`; }
async function drawAlerts() {
  const box = $("alerts"); if (!canAlert()) return box.replaceChildren(el("p.soft", "This browser can't show alerts." + (PC ? "" : " Open the app from your home screen.")));
  const on = Notification.permission === "granted" && !!await sub().catch(() => null), b = el("button" + (on ? "" : ".go"), on ? "Turn off" : "Turn on");
  b.onclick = async () => { b.disabled = true; b.textContent = "Working…"; await act(on ? "Turn off alerts" : "Turn on alerts", on ? alertsOff : alertsOn); drawAlerts(); draw(); };
  box.replaceChildren(el("div.row", el("div", el("b", "Alerts on this " + HERE), el("p" + (on ? ".on" : ".off"), on ? "On" : "Off")), b));
}
const ago = v => { const m = Math.max(0, Math.round((Date.now() - Date.parse(v)) / 6e4)); return m < 1 ? "just now" : m < 60 ? m + " min ago" : time(v); }, lasts = v => { const m = Math.max(0, Math.floor((Date.now() - Date.parse(v)) / 6e4)); return m < 1 ? "under a minute" : m < 60 ? m + " min" : `${Math.floor(m / 60)} h ${m % 60} min`; };
let live = null, watching = false, liveAt = 0, tried = 0, known = null, box = null;
function drawLive() {
  if (!live) return; const l = live, first = !known, isNew = f => !first && !known.has(f.id);
  const jobs = l.work.map(w => { const i = el("i"); i.style.width = (w.of ? 100 * w.done / w.of : 0) + "%"; return el("div.count.job", el("div", el("b", w.name), el("span.soft.small", lasts(w.since))), el("p.small", w.step + (w.stepSince && Date.now() - Date.parse(w.stepSince) > 6e4 ? ", " + lasts(w.stepSince) + " so far" : "")), el("div.bar", i)); });
  const top = el("p.pulse", l.work.length ? `${l.work.length} ${l.work.length === 1 ? "job" : "jobs"} working now` : "Nothing is working right now"); if (!l.work.length) top.className = "pulse off";
  const news = l.feed.slice(0, 8).map(f => row(f.text, ago(f.at), isNew(f) ? ".new" : ""));
  if (!box) { box = {top: el("div"), news: el("div"), pics: el("div.all")}; $("live").replaceChildren(box.top, box.news, box.pics); }
  box.top.replaceChildren(top, ...jobs, ...(l.line.length ? [el("p.small.soft", "In line: " + [...new Set(l.line)].join(", "))] : []), ...(l.stale ? [el("p.note", l.stale)] : []));
  box.news.replaceChildren(el("h2", "Just happened"), ...news); known = new Set(l.feed.map(f => f.id));
  drawNewest();
}
// ---- listings: newest first, search, and one listing up close
let cat = null, kindOf = "", rows = [], upTo = 0, asked = 0;
const dayOf = d => new Date(d + "T12:00").toLocaleDateString([], {month: "short", day: "numeric", year: "numeric"});
function shot(l, n = 0) { const i = el("img"); i.alt = ""; i.loading = "lazy"; i.referrerPolicy = "no-referrer"; i.onerror = () => i.replaceWith(el("div.nopic", KINDS[l.kind])); if (!l.pics[n]) return el("div.nopic", KINDS[l.kind]); i.src = l.pics[n]; return i; }
function tile(l) { const b = el("button.tile", shot(l), el("span", l.words)); b.onclick = () => open(l); return b; }
function open(l) {
  const d = $("one"), name = el("h2", l.words), shut = el("button", "Close");
  name.id = "onename"; shut.onclick = () => history.back();
  const pics = el("div.big", ...(l.pics.length ? l.pics.map((_, n) => shot(l, n)) : [el("div.nopic", "No picture yet")]));
  const go = [onAmazon(l), l.product && cat?.store ? link("Open in Shopify", `https://admin.shopify.com/store/${new URL(cat.store).hostname.split(".")[0]}/products/${l.product}`) : "",
    onStore(l)].filter(Boolean);
  d.className = "item"; d.replaceChildren(el("div.top", el("p.soft.small", `${KINDS[l.kind]} · listed ${dayOf(l.day)}${l.made ? " at " + time(l.made) : ""}`), shut), pics, el("div", name,
    row("Amazon", l.asin ? "Listed" : l.onAmazon ? "Sent, waiting for its page" : "Not listed"), row("Shopify", l.onShopify ? "Listed" : "Not listed"), el("div.links", ...go)));
  history.pushState({one: 1}, ""); d.showModal(); d.scrollTop = 0;
}
function zoom(i) {   // a design, as large as the screen allows
  const d = $("one"), shut = el("button", "Close"), name = el("h2", i.alt), big = el("img"); name.id = "onename"; big.src = i.src; big.alt = i.alt; shut.onclick = () => history.back();
  d.className = "look"; d.replaceChildren(el("div.top", name, shut), big); history.pushState({one: 1}, ""); d.showModal();
}
$("one").onclick = e => { if (PC && e.target === $("one")) { const r = $("one").getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) history.back(); } };
addEventListener("hashchange", () => { const t = shop && wanted(); if (t) show(t); });
addEventListener("popstate", () => { if ($("one").open) $("one").close(); });   // the phone's back button closes it
$("one").oncancel = e => { e.preventDefault(); history.back(); };
async function drawNewest() {
  if (!box || !shop) return; const s = shop; try { cat = await s.catalog(); if (box.key === cat.updated) return; const m = Object.keys(cat.months), list = [...await s.month(m[0]), ...(cat.months[m[0]] < 200 && m[1] ? await s.month(m[1]) : [])]; if (s !== shop) return;
    box.key = cat.updated; const some = (k, n) => el("div.strip", ...list.filter(l => l.kind === k).slice(0, n).map(tile));
    box.pics.replaceChildren(el("h2", "Newest white mugs"), some("w", 12), el("h2", "Newest black mugs"), some("b", 12), el("h2", "Newest blankets"), some("k", 6)); }
  catch { if (!box.key) box.pics.replaceChildren(el("p.note", "Couldn't load the newest listings.")); }
}
async function search(more) {
  if (!shop) return; const s = shop, turn = ++asked, words = $("find").value.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").filter(Boolean); if (!more) { upTo = 0; } const want = upTo + 24;
  $("found").textContent = "Looking…";
  try {
    cat = await s.catalog(); const hit = []; let left = false, n = 0;
    for (const m of Object.keys(cat.months)) {   // older months load only when needed: to search them, or to scroll that far
      if (!words.length && hit.length >= want) { left = true; break; }
      const list = await s.month(m); if (turn !== asked || s !== shop) return;
      for (const l of list) if ((!kindOf || l.kind === kindOf) && words.every(w => l.find.includes(w))) hit.push(l);
    }
    const next = hit.slice(upTo, want); if (!more) $("grid").replaceChildren(); $("grid").append(...next.map(tile)); upTo = want; $("more").hidden = !left && hit.length <= want;
    $("found").textContent = words.length ? `${num(hit.length)} found` : kindOf ? `Newest ${KINDS[kindOf].toLowerCase()}s first` : `${num(cat.total)} listings, newest first`;
    if (!hit.length) $("found").textContent = "Nothing found. Try fewer words.";
  } catch (e) { if (turn === asked) $("found").textContent = e instanceof Problem ? e.message : "Couldn't load the listings."; }
}
{ let t = 0; $("find").oninput = () => { clearTimeout(t); t = setTimeout(() => search(), 350); }; $("find").onkeydown = e => { if (e.key === "Enter") e.target.blur(); }; $("more").onclick = () => search(true);
  $("kinds").append(...[["", "All"], ...Object.entries(KINDS).filter(k => k[0] !== "d").map(([k, n]) => [k, n + "s"])].map(([k, n]) => { const b = el("button", n); b.setAttribute("aria-pressed", k === kindOf); b.onclick = () => { kindOf = k; for (const x of $("kinds").children) x.setAttribute("aria-pressed", x === b); search(); }; return b; })); }
async function watch() {   // every 15 seconds, only while the Live tab is on screen
  if (!shop || tab !== "live" || document.visibilityState !== "visible" || watching) return; watching = true; tried = Date.now(); const s = shop;
  try { const n = await s.live(); if (s !== shop) return; live = n; liveAt = Date.now(); drawLive(); }
  catch (e) { if (s !== shop) return; if (e.status === 401) return signout("GitHub no longer accepts this key. Make a new one."); const why = e instanceof Problem ? e.message : "Couldn't read what's going on."; if (live) { live.stale = `${why} This is from ${time(liveAt)}.`; drawLive(); } else $("live").replaceChildren(el("p.note", why)); }
  finally { watching = false; }
}
setInterval(() => { if (Date.now() - tried >= 14500) watch(); }, 5000); document.addEventListener("visibilitychange", () => watch());
function fresh() { const m = Math.round((Date.now() - checked) / 6e4); $("fresh").textContent = !shop ? "" : loading ? "Checking the shop…" : !checked ? "" : m < 1 ? "Up to date" : m < 60 ? `Checked ${m} min ago` : "Checked at " + time(checked); }
async function load(again) {
  if (loading) { await loading; if (!again) return; }
  const s = shop, next = {missing: []}; let gone = false;
  loading = (async () => {
    const part = async (name, fn) => { try { Object.assign(next, await fn()); } catch (e) { next.missing.push(name); if (e.status === 401) gone = true; else if (e instanceof Problem) say(e.message); } };   // one part that can't be read must not blank the app
    await Promise.all([part("designs", async () => { const designs = await s.designs(); if (s === shop) { now = {...now, designs, missing: now.missing.filter(m => m !== "designs")}; draw(); } return {designs}; }), part("numbers", () => s.numbers()), part("requests", async () => ({threads: await s.threads()})), part("the plan", () => s.plan()), part("jobs", () => s.jobs()), part("what's next", async () => ({next: await s.next()}))]);
  })();
  fresh(); await loading; loading = null; if (s !== shop) return;
  if (gone) return signout("GitHub no longer accepts this key. Make a new one.");
  if (next.missing.length < 6) checked = Date.now(); now = {...now, ...next}; draw();
}
function show(t) { tab = t; document.querySelectorAll("nav button").forEach(b => { b.setAttribute("aria-selected", b.dataset.tab === t); $(b.dataset.tab).hidden = !shop || b.dataset.tab !== t; }); $("plan").hidden = $("today").hidden; $("head").textContent = shop ? {designs: "Designs", live: "Live", listings: "Listings", claude: "Ask Claude", today: "Today", controls: "Controls"}[t] : "MugsnTees"; scrollTo(0, 0); if (t === "live" && shop) { if (!live && !$("live").children.length) $("live").replaceChildren(el("p.soft", "Looking at what's running…")); watch(); } if (t === "listings" && shop && !$("grid").children.length) search(); if (t === "controls" && shop) drawAlerts(); }
function start(s) { shop = s; $("signin").hidden = true; document.querySelector("nav").hidden = $("refresh").hidden = false; say(""); show(tab); draw(); load(); }
const TABS = ["designs", "live", "listings", "claude", "today", "controls"], wanted = () => { const t = location.hash.slice(1); if (TABS.includes(t)) { history.replaceState(null, "", location.pathname + location.search); return t; } return ""; };   // an alert opens its own tab
function signout(why) { if (canAlert()) sub().then(s => s?.unsubscribe()).catch(() => {}); now.threads = null; talked = ""; replying = 0; $("threads").replaceChildren(); keep.set("key", null); keep.set("repo", null); shop = null; now = {missing: []}; live = known = box = cat = null; $("grid").replaceChildren(); $("find").value = ""; asked++; shown = ""; checked = 0; for (const p in pics) { URL.revokeObjectURL(pics[p]); delete pics[p]; } planned = ""; for (const i of ["designs", "live", "plan", "today", "lanes", "alerts"]) $(i).replaceChildren(); document.querySelector("nav").hidden = $("refresh").hidden = true; $("signin").hidden = false; show("designs"); fresh(); say(why); tell(""); badge(0); }

$("make").href = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({name: `MugsnTees ${HERE} app`, description: `Approve designs, pause and start listing from my ${HERE}.`, expires_in: "366", contents: "write", issues: "write", actions: "read"});
const tell = t => { $("keysay").textContent = t; $("keysay").hidden = !t; if (t) $("keysay").scrollIntoView({block: "center"}); };   // right under the button, never behind the keyboard
$("keyform").onsubmit = async e => {
  e.preventDefault(); const b = e.target.querySelector("button"), typed = $("key").value, k = typed.match(/github_pat_\w+/)?.[0] || ""; if (b.disabled) return;
  $("key").blur();
  if (!typed.trim()) return tell("The box is empty. Copy the key on GitHub, then press and hold in the box and choose Paste.");
  if (k.length < 40) return tell(typed.includes("ghp_") ? "That's an older kind of key that opens everything. Use the red button above to make one for the shop only." : `That doesn't look like the whole key. It starts with github_pat_ and is about 93 characters long; this has ${typed.trim().length}.`);
  b.disabled = true; b.textContent = "Checking the key…"; tell("");
  try { const s = await Shop.open(k); $("key").value = ""; const kept = keep.set("key", k) && keep.set("repo", s.repo); start(s); if (!kept) say("This " + HERE + " won't remember the key, so you'll be asked again next time."); }
  catch (x) { tell(x instanceof Problem ? x.message : "Couldn't check the key: " + String(x?.message || x).slice(0, 120)); }
  b.disabled = false; b.textContent = "Open the app";
};
$("key").oninput = () => { if (/github_pat_\w{60,}/.test($("key").value)) $("keyform").requestSubmit(); };   // a pasted key opens the app by itself
document.querySelectorAll("nav button").forEach(b => { b.onclick = () => show(b.dataset.tab); });
$("refresh").onclick = async () => { $("refresh").disabled = true; say(""); await Promise.all([load(), watch(), tab === "listings" ? search() : 0]); $("refresh").disabled = false; };
{ const b = $("out"); let t = 0; b.onclick = () => { if (!t) { b.textContent = TAP + " again to remove it"; t = setTimeout(() => { t = 0; b.textContent = "Remove the key from this " + HERE; }, 5000); return; } clearTimeout(t); t = 0; b.textContent = "Remove the key from this " + HERE; signout("Removed. To stop the key for good, delete it on GitHub too."); }; }
const due = () => { if (shop && document.visibilityState === "visible" && !loading && Date.now() - checked > 12e4) load(); fresh(); };
setInterval(due, 30000); document.addEventListener("visibilitychange", due);
if ("serviceWorker" in navigator) { navigator.serviceWorker.register("sw.js").catch(() => {}); navigator.serviceWorker.onmessage = e => { if (shop && TABS.includes(e.data?.tab)) { if ($("one").open) history.back(); show(e.data.tab); load(true); } }; }
{ const k = keep.get("key"), r = keep.get("repo"); if (k && r) { tab = wanted() || tab; start(new Shop(k, r)); } else { $("signin").hidden = false; show("designs"); } }
// ---- on a computer
if (PC) {
  for (const e of document.querySelectorAll("[data-pc]")) e.textContent = e.dataset.pc;
  let ask = null; const b = $("install");
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; b.hidden = false; });
  addEventListener("appinstalled", () => { b.hidden = true; });
  b.onclick = async () => { if (!ask) return; b.hidden = true; const a = ask; ask = null; await a.prompt(); };
  addEventListener("keydown", e => {   // 1 to 6 open the tabs, / starts a search
    if (!shop || $("one").open || e.ctrlKey || e.altKey || e.metaKey || e.target.closest("input,textarea")) return;
    if (TABS[e.key - 1]) show(TABS[e.key - 1]); else if (e.key === "/") { e.preventDefault(); show("listings"); $("find").focus(); }
  });
}
