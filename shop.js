// Reads the shop's private GitHub project and carries out the owner's decisions there. No shop data lives in this file.
const API = "https://api.github.com";
const LABELS = {"blanket-review": "Blanket", "mug-review": "Mug"}, FIX = "Fix asked by the owner for", CLAUDE = "<!-- claude", WORKING = "<!-- claude working -->";
const spoken = t => t.replace(/^<!--[\s\S]*?-->\s*/, ""), clean = t => t.trim().replaceAll("@", "@\u200b").replaceAll("<!--", "<!\u200b--");
const box = () => /^- \[([ xX])\] (Approve|Reject|Hold) `([a-z0-9-]+)`[ \t]*(?=\r?$)/gm;
export const LANES = {   // name, and the one true/false it changes in the settings file
  white: ["White mugs", /^( "running": )(true|false)/m, c => c],
  black: ["Black mugs", /^( "black_lane": \{\s*"running": )(true|false)/m, c => c.black_lane]};
const JOBS = {"Amazon bulk lister": "Listing mugs", "Black mug lane": "Listing black mugs", "Shopify catalogue sync": "Copying listings to Shopify", "Shopify lifestyle photos": "Shopify photos",
  "Publish approved blanket": "Publishing a blanket", "Approve daily blankets": "Saving your blanket decisions", "Amazon learning runner": "Checking what sells", "Amazon dashboard data": "Updating the numbers",
  "Free illustrations (FLUX on the owner's PC)": "Drawing on your PC", "Amazon daily health check": "Amazon health check", "Amazon trademark screen": "Trademark check", "Amazon handling time": "Checking 5-day handling", "Shopify storefront": "Shopify store upkeep", "Approve picture mugs": "Listing your approved mugs", "Phone app listings": "Updating the Listings tab", "Phone alerts": "Phone alerts", "Amazon remove designs": "Removing listings from Amazon"};
// The live view: job steps and saves in plain words. Housekeeping steps are left out of what it says, not out of the bar.
const STEPS = [[/^List a batch on Amazon/, "Listing mugs on Amazon"], [/^Finish listings on Amazon/, "Adding details and search words on Amazon"], [/^List the next black mugs/, "Listing black mugs and setting photos"], [/^List the approved mugs/, "Listing your approved mugs"],
  [/^Publish next products to Shopify/, "Copying mugs to Shopify"], [/^New designs straight to Shopify/, "Adding new designs to Shopify"], [/^New product types/, "Checking other products"], [/lifestyle photos/i, "Adding lifestyle photos"], [/^Today's listing plan/, "Planning today's mugs"], [/^Run review-lane/, "Reading new sayings before they're listed"],
  [/^Update the app/, "Updating the Listings tab"], [/^(Save|Saving)\b/, "Saving the work"], [/^Redraw waiting/, "Redrawing older mugs"], [/^Refresh dashboard/, "Updating the numbers"], [/^Refresh collection covers/, "Updating shop covers"], [/^(Set up job|Run (actions|pip|echo|claude|git|python3 (-m unittest|amazon\/mug_workflow))|Verify|Install|Set who)/, "Getting ready"], [/^(Clean|Post |Complete|Start the|Keep going)/, "Finishing up"]];
const SAVES = [[/^shopify photos/, "New photos on Shopify"], [/^shopify sync/, "More mugs copied to Shopify"], [/^amazon: validated batch state/, "A batch of mugs listed on Amazon"], [/^amazon: black mug lane/, "Black mugs listed"], [/^learning runner/, "Checked what sells"], [/^blankets: owner decisions/, "Your blanket decisions saved"], [/^amazon: publish blankets/, "Blankets listed"],
  [/^blankets: daily drafts/, "New blankets ready to review"], [/^mugs: new designs/, "New mugs ready to review"], [/^mugs: owner decisions/, "Your mug decisions saved"], [/^(mugs: (publish|photos)|amazon: publish picture mugs)/, "Picture mugs listed"], [/^amazon: general funny sayings/, "New funny sayings written"], [/^review lane .*?: (\d+) approved/, "$1 sayings passed review"], [/^amazon: dashboard data/, "Numbers updated"], [/^amazon: owner (started|paused) (.*) from/, "You $1 $2"]];
const words = (list, t) => { const f = list.find(([r]) => r.test(t)); return f && f[1].replace(/\$(\d)/g, (_, n) => t.match(f[0])[n]); };
const QUIET = ["GEEKOM clock", "GEEKOM disk space", "POD automation", "Phone alerts"];
const SOON = {"lister-kickoff": "First mugs of the day", "review-lane": "Mug review", "funny-writer": "Writing new sayings", "daily-review": "Daily quality review", "shirt-writer": "Writing shirts",
  "market-scan": "Market scan", "weekly-review": "Weekly sales review", "trend-report": "Your daily plan", "handling-time": "Checking 5-day handling", "blanket-director": "Picking blanket art", "black-lane": "Next black mugs"};
export class Problem extends Error {}
const wait = ms => new Promise(r => setTimeout(r, ms));
const b64 = t => { let s = ""; for (const b of new TextEncoder().encode(t)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = t => new TextDecoder("utf-8", {ignoreBOM: true}).decode(Uint8Array.from(atob(t.replace(/\s/g, "")), c => c.charCodeAt(0)));
const pacific = d => new Intl.DateTimeFormat("en-CA", {timeZone: "America/Los_Angeles"}).format(d);

export const KINDS = {w: "White mug", b: "Black mug", t: "Shirt", k: "Blanket", d: "Desk mat"};
const CAMERAS = {w: ["65216", [["6312", "left"], ["6311", "right"], ["10411", "context-2"], ["71738", "context-5"]]], b: ["65217", [["6406", "left"], ["6407", "right"], ["10407", "context-2"], ["6564", "context-3"]]]};
const plain = t => t.replace(/^(Funny )?(Black )?Coffee Mug (?=\S)/, "").replace(/,? (\d\dx\d\d|11oz)\b.*$/, "");
function listing([words, kind, day, amazon, asin, shopify, product, pic]) {
  const c = CAMERAS[kind], id = shopify || amazon;
  return {ids: [amazon, shopify], words: plain(words), full: words, kind, day, made: parseInt([amazon, shopify].filter(Boolean).sort()[0].slice(0, 8), 16) * 1000, asin, product, onAmazon: !!amazon, onShopify: !!shopify, find: words.toLowerCase().replace(/[^a-z0-9 ]/g, ""), pics: c ? c[1].map(([n, v]) => `https://images.printify.com/mockup/${id}/${c[0]}/${n}/m.jpg?camera_label=${v}`) : pic.startsWith("https://images.printify.com/") ? [pic] : []};
}
export class Shop {
  constructor(key, repo) { this.key = key; this.repo = repo; this.seen = new Map(); }
  async call(path, {method = "GET", body, raw, watch} = {}) {   // watch: asked often; GitHub answers "same as before" for free
    let r; const old = watch && this.seen.get(path);
    try { r = await fetch(API + path, {method, cache: "no-store", headers: {Authorization: "Bearer " + this.key, Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(old && {"If-None-Match": old.tag})}, body: body && JSON.stringify(body), signal: method === "GET" ? AbortSignal.timeout(45000) : undefined}); }
    catch { throw new Problem("No connection. Check your signal and try again."); }
    if (r.status === 304 && old) return old.data;
    if (r.ok) { const data = await (raw ? r.blob() : r.json()).catch(() => { throw new Problem("The connection dropped. Try again."); }), tag = r.headers.get("etag"); if (watch && tag) { this.seen.delete(path); this.seen.set(path, {tag, data}); if (this.seen.size > 80) this.seen.delete(this.seen.keys().next().value); } return data; }
    const e = new Problem(r.status === 401 ? "GitHub no longer accepts this key. Make a new one." : r.status === 429 || r.headers.get("x-ratelimit-remaining") === "0" ? "GitHub asked for a short break. Try again in a few minutes."
      : r.status === 403 || r.status === 404 ? "This key isn't allowed to do that." : `GitHub answered with an error (${r.status}).`);
    e.status = r.status; throw e;
  }
  on(path, o) { return this.call(`/repos/${this.repo}/${path}`, o); }
  blob(path, ref = "main", o) { return this.on(`contents/${path}?ref=${ref}`, {raw: true, ...o}); }
  async file(path) { return (await this.blob(path)).text(); }
  async json(path) { return JSON.parse(await this.file(path)); }

  // The key should open exactly one private project; that is the shop.
  static async open(key) {
    const s = new Shop(key), mine = (await s.call("/user/repos?visibility=private&per_page=20")).filter(r => r.private);
    if (!mine.length) throw new Problem("The key works, but it can't see the shop's project. On GitHub, open the key, choose Only select repositories, pick the project ending in -automation and save. Then paste it again.");
    if (mine.length > 1) throw new Problem("The key works, but it opens more than one private project. On GitHub, open the key, choose Only select repositories, pick only the project ending in -automation and save. Then paste it again.");
    s.repo = mine[0].full_name; await s.json("amazon/control.json"); return s;
  }

  // ---- decisions
  async review(d) {
    const i = await this.on(`issues/${Number(d.issue)}`);
    if (i.state !== "open" || !i.labels.some(l => LABELS[l.name])) throw new Problem("That review is already closed.");
    if (![...i.body.matchAll(box())].some(m => m[3] === d.slug)) throw new Problem("That design isn't on this review.");
    return i;
  }
  async decide(d, choice) {
    for (let n = 0; n < 4; n++) {   // two taps close together edit the same review: check that this one stayed
      const i = await this.review(d), mine = [...i.body.matchAll(box())].filter(m => m[3] === d.slug && m[1] !== " ").map(m => m[2]);
      if (mine.length === 1 && mine[0] === choice) return choice === "Reject" ? "Rejected. It won't be listed." : d.kind === "Blanket" ? "Approved. It's being listed on Shopify and Amazon now." : "Approved. It's being listed on Shopify and Amazon now. Photos follow within a few hours.";
      const other = choice === "Approve" ? "Reject" : "Approve";
      if (mine.includes(other)) throw new Problem(`You already chose ${other} for this one.`);
      await this.on(`issues/${i.number}`, {method: "PATCH", body: {body: i.body.replace(box(), (all, m, what, slug) => slug === d.slug ? `- [${what === choice ? "x" : " "}] ${what} \`${slug}\`` : all)}});
      await wait(1500);
    }
    throw new Problem("Couldn't save the choice. Please tap again.");
  }
  async fix(d, words) {
    const note = clean(words.replace(/\s+/g, " ")).slice(0, 1000); if (!note) throw new Problem("Write what to fix first.");
    const i = await this.review(d); await this.on(`issues/${i.number}/comments`, {method: "POST", body: {body: `${FIX} \`${d.slug}\`: ${note}`}});
    return "Off your list. Claude starts on it within about 10 minutes if your PC is on, and the new version comes back here.";
  }
  // the owner changed their mind: their own note goes away, and the design is back as it was
  async unfix(d) { for (const id of d.fixing) try { await this.on(`issues/comments/${Number(id)}`, {method: "DELETE"}); } catch (e) { if (e.status !== 404) throw e; } return "It's back on your list."; }
  async turn(lane, on) {
    const [name, find, part] = LANES[lane];
    for (let n = 0; ; n++) {   // the lister saves all day; try again if it saved in between
      const got = await this.on("contents/amazon/control.json?ref=main"), text = unb64(got.content), want = JSON.parse(text);
      if (part(want).running === on) return `${name} were already ${on ? "on" : "paused"}.`;
      const next = text.replace(find, (_, a) => a + on); part(want).running = on;
      if (JSON.stringify(JSON.parse(next)) !== JSON.stringify(want)) throw new Problem("The settings file looks different than expected, so nothing was changed.");
      try { await this.on("contents/amazon/control.json", {method: "PUT", body: {message: `amazon: owner ${on ? "started" : "paused"} ${name.toLowerCase()} from the phone app [skip ci]`, branch: "main", sha: got.sha, content: b64(next)}}); }
      catch (e) { if (e.status === 409 && n < 3) { await wait(1500); continue; } throw e; }
      return on ? `${name} are on again. The next batch starts on its usual schedule.` : `${name} paused. A batch already running finishes first.`;
    }
  }

  // ---- what the screens show
  async designs(now = Date.now()) {
    const o = {watch: true}, saved = async p => { try { return JSON.parse(await (await this.blob("amazon/" + p + ".json", "main", o)).text()); } catch (e) { if (e.status === 401) throw e; return {}; } };   // without the records the designs still show
    const since = new Date(now - 4 * 864e5).toISOString().slice(0, 10) + "T00:00:00Z", asks = Object.entries(LABELS).flatMap(([label, kind]) => ["state=open&per_page=30", `state=closed&since=${since}&per_page=15`].map(async q => (await this.on(`issues?labels=${label}&${q}`, o)).map(i => ({...i, kind}))));
    const [mugs, blankets, mugLog, blanketLog, ...found] = await Promise.all([...["mug_reviews", "blanket_copy", "picture_mug_listed", "blanket_listed"].map(saved), ...asks]);
    const issues = found.flat().sort((a, b) => b.number - a.number), talk = await Promise.all(issues.map(async i => i.comments && i.state === "open" ? (await this.on(`issues/${i.number}/comments?per_page=100`, o)) : []));
    const out = [], had = new Set();   // newest review first: a design shown again replaces its older card
    for (const [n, i] of issues.entries()) {
      const notes = talk[n], kind = i.kind;
      for (const part of (i.body || "").split(/^---\s*$/m).slice(1)) {
        const boxes = [...part.matchAll(box())]; if (!boxes.length) continue;
        const slug = boxes[0][3], rec = (kind === "Mug" ? mugs : blankets)[slug] || {}, log = (kind === "Mug" ? mugLog : blanketLog)[slug] || {}, choice = boxes.find(b => b[1] !== " ")?.[2] || "";
        if (had.has(slug)) continue; had.add(slug);
        const undecided = !choice || choice === "Hold"; if (undecided && (i.state !== "open" || rec.replaced || rec.approved || rec.rejected)) continue;
        const lines = part.split("\n").map(l => l.trim()).filter(Boolean), isNote = n => n.body.startsWith(`${FIX} \`${slug}\`: `), last = notes.findLastIndex(n => n.body.startsWith(CLAUDE) && n.body.split("\n")[0].includes(`\`${slug}\``)),
          asked = notes.filter(isNote).at(-1), said = last > notes.indexOf(asked) ? notes[last].body : "", unanswered = notes.slice(last + 1).filter(isNote).map(n => n.id);
        const up = r => !!r && (kind === "Mug" ? !!r.published : r.published !== false), day = [log.shopify?.date, log.amazon?.date, rec.approved?.match(/\d{4}-\d\d-\d\d/)?.[0]].filter(Boolean).sort().pop() || pacific(new Date(now));
        if (choice === "Reject" || choice === "Approve" && Date.parse(day + "T12:00Z") < now - 3.5 * 864e5 && up(log.shopify) && up(log.amazon)) continue;
        out.push({slug, kind, issue: i.number, price: (part.match(/\$\d+(?:\.\d\d)?/) || i.body.match(/\$\d+(?:\.\d\d)?/))?.[0] || "", words: lines[0].replace(/^#+\s*/, ""), title: lines[1] || "", quality: (lines.find(l => l.startsWith("Print quality:")) || "").replace("Print quality: ", ""),
          choice, answer: said ? spoken(said).split("\n").slice(1).join("\n") || spoken(said) : "", state: choice === "Approve" ? {shopify: up(log.shopify), amazon: up(log.amazon), stopped: rec.stopped || "", day, slow: !rec.stopped && !(up(log.shopify) && up(log.amazon)) && Date.parse(day + "T12:00Z") < now - 1.5 * 864e5, ids: [log.amazon?.printify, log.shopify?.printify].filter(Boolean)} : null, fix: asked ? asked.body.slice(asked.body.indexOf(": ") + 2) : "", fixing: undecided && unanswered.length ? unanswered : null,
          pics: [...part.matchAll(/!\[([a-z-]+)\]\(https:\/\/github\.com\/[^)]*?\/blob\/art-generated\/([^)?]+)/g)].map(m => [m[1], m[2]])});
      }
    }
    return out;
  }
  // the listing record of an approved design, once the shop's list has it: that is where the store links come from
  async found(d) {
    const c = await this.catalog(), months = Object.keys(c.months), at = months.indexOf(d.state.day.slice(0, 7));
    for (const m of new Set([months[Math.max(at, 0)], months[0]])) { const l = m && (await this.month(m)).find(l => l.ids.some(i => i && d.state.ids.includes(i))); if (l) return l; }
    return null;
  }
  // ---- requests to Claude: one conversation each, picked up on the owner's PC
  async threads() {
    const o = {watch: true}, list = (await this.on("issues?labels=app-request&state=all&per_page=15", o)).filter(i => i.user.login === this.repo.split("/")[0]);
    return Promise.all(list.map(async i => {
      const said = i.comments ? await this.on(`issues/${i.number}/comments?per_page=100`, o) : [], talk = [{claude: false, text: i.body || i.title, at: i.created_at}]; let working = false;
      for (const c of said) { working = c.body.startsWith(WORKING); if (!working) talk.push({claude: c.body.startsWith(CLAUDE), text: spoken(c.body), at: c.created_at}); }
      return {number: i.number, open: i.state === "open", talk, state: i.state !== "open" ? "done" : working ? "working" : talk.at(-1).claude ? "answered" : "waiting"};
    }));
  }
  async ask(words) {
    const t = clean(words).slice(0, 4000); if (!t) throw new Problem("Write what you need first.");
    await this.on("issues", {method: "POST", body: {title: "App: " + t.replace(/\s+/g, " ").slice(0, 70), body: t, labels: ["app-request"]}});
    return "Sent. It waits in line until your PC is on.";
  }
  async more(number, words) {
    const t = clean(words).slice(0, 4000); if (!t) throw new Problem("Write your reply first.");
    await this.on(`issues/${Number(number)}/comments`, {method: "POST", body: {body: t}}); await this.on(`issues/${Number(number)}`, {method: "PATCH", body: {state: "open"}});
    return "Sent. It waits in line until your PC is on.";
  }
  // ---- the daily trend report: a yes goes to Claude like any request, a no is only written down so it isn't suggested again
  async plan() { try { return {plan: await this.json("amazon/trend_report.json")}; } catch (e) { if (e.status === 404) return {plan: null}; throw e; } }
  async reply(p, yes) {
    if (!/^\d{4}-\d\d-\d\d-[a-e]$/.test(p.id)) throw new Problem("This idea can't be sent. Refresh and try again.");
    const i = await this.on("issues", {method: "POST", body: {title: "App: " + (yes ? "Plan: " : "Not now: ") + clean(p.title).slice(0, 70), body: (yes ? "Do this from the plan" : "Not this one from the plan") + ` (${p.id}): ${clean(p.title)}` + (yes ? `\n\nWhat to do: ${clean(p.steps)}\n\nHow we know it worked: ${clean(p.measure)}` : ""), labels: ["app-request"]}});
    if (!yes) await this.on(`issues/${Number(i.number)}`, {method: "PATCH", body: {state: "closed", state_reason: "not_planned"}});
    return yes ? "Sent to Claude. It starts when your PC is on, and answers in the Claude tab." : "Noted. It won't be suggested again.";
  }
  async drop(number) { await this.on(`issues/${Number(number)}`, {method: "PATCH", body: {state: "closed", state_reason: "not_planned"}}); return "Taken out of the line."; }
  // ---- phone alerts: the shop sends them, this only gives it the phone's address
  async alertKey() { try { return (await this.json("automation/phone/key.json")).public; } catch (e) { if (e.status === 404 || e.message.includes("isn't allowed")) throw new Problem("The shop isn't ready to send alerts yet. Try again in a few minutes."); throw e; } }
  async addPhone(id, phone) {
    const path = `contents/automation/phone/phones/${id}.json`;
    try { await this.on(path + "?ref=main"); return; } catch (e) { if (e.status !== 404) throw e; }
    for (let n = 0; ; n++) try { return await this.on(path, {method: "PUT", body: {message: "phone app: alerts on for a phone", branch: "main", content: b64(JSON.stringify(phone, null, 1) + "\n")}}); } catch (e) { if (e.status !== 409 || n > 2) throw e; await wait(1500); }
  }
  async dropPhone(id) {
    const path = `contents/automation/phone/phones/${id}.json`; let got;
    for (let n = 0; ; n++) try { got = await this.on(path + "?ref=main"); return await this.on(path, {method: "DELETE", body: {message: "phone app: alerts off for a phone [skip ci]", branch: "main", sha: got.sha}}); } catch (e) { if (e.status === 404) return; if (e.status !== 409 || n > 2) throw e; await wait(1500); }
  }
  picture(path) { return this.blob(path, "art-generated"); }
  async jobs() {
    const runs = (await this.on("actions/runs?per_page=100")).workflow_runs, running = [], trouble = [], seen = new Set();
    const name = r => JOBS[r.name] || (r.display_title || r.name).replace("Claude job: ", "Claude: ");
    for (const r of runs) {   // newest first; a job that has worked again since is no longer a problem
      if (QUIET.includes(r.name)) continue;
      if (r.status !== "completed") running.push({name: name(r), since: r.run_started_at, waiting: r.status !== "in_progress"});
      else if (["success", "failure", "timed_out"].includes(r.conclusion) && !seen.has(r.path)) { seen.add(r.path); if (r.conclusion !== "success" && Date.now() - Date.parse(r.updated_at) < 864e5) trouble.push({name: name(r), at: r.updated_at}); }
    }
    const dogs = (await this.on("issues?labels=watchdog&state=open&per_page=5")).flatMap(i => (i.body || "").split("\n").filter(l => l.startsWith("- ")).map(l => ({text: l.slice(2).trim(), at: i.updated_at})));
    return {running, trouble, dogs};
  }
  // ---- live: what each job is doing this minute, what was just saved, and the newest listings
  async live() {
    const o = {watch: true}, [a, b, c2, commits] = await Promise.all([this.on("actions/runs?status=in_progress&per_page=30", o), this.on("actions/runs?status=queued&per_page=30", o), this.on("actions/runs?status=pending&per_page=30", o), this.on("commits?per_page=40", o)]);
    const name = r => JOBS[r.name] || (r.display_title || r.name).replace("Claude job: ", "Claude: "), shown = r => !QUIET.includes(r.name);
    const work = await Promise.all(a.workflow_runs.filter(shown).map(async r => {
      const jobs = (await this.on(`actions/runs/${r.id}/jobs?per_page=30`, o)).jobs, j = jobs.find(j => j.status === "in_progress") || jobs[0], steps = j?.steps || [], at = steps.find(s => s.status === "in_progress");
      return {id: r.id, name: name(r), since: r.run_started_at, step: at ? words(STEPS, at.name) || at.name.replace(/^Run /, "").replace(/\s*\([^)]*\)/g, "").slice(0, 80) : "Getting ready", stepSince: at?.started_at || "", done: steps.filter(s => s.status === "completed").length, of: steps.length, machine: j?.runner_name || ""};
    }));
    const feed = []; let last = "";
    for (const c of commits) { const t = words(SAVES, c.commit.message.split("\n")[0]), at = c.commit.committer.date; if (t && t !== last) { feed.push({id: c.sha, text: t, at}); last = t; } }   // the same news twice in a row shows once
    return {work: work.sort((x, y) => x.name.localeCompare(y.name)), line: [...b.workflow_runs, ...c2.workflow_runs].filter(r => shown(r) && Date.now() - Date.parse(r.created_at) < 864e5).map(name), feed: feed.slice(0, 15)};
  }
  // ---- every listing: a slim list the shop rewrites after each listing job, one file a month
  async catalog() {
    const i = JSON.parse(await (await this.blob("index.json", "app-index")).text());
    if (this.cat?.updated !== i.updated) { const old = this.cat; this.cat = {...i, rows: {}}; for (const m in old?.rows || {}) if (old.months[m] === i.months[m] && m !== Object.keys(i.months)[0]) this.cat.rows[m] = old.rows[m]; }
    return this.cat;
  }
  async month(m) {
    const c = this.cat; c.rows[m] ||= this.blob(m + ".json", "app-index").then(async b => JSON.parse(await b.text()).reverse().map(listing));
    try { return await c.rows[m]; } catch (e) { delete c.rows[m]; throw e; }
  }
  async next(now = new Date()) {
    const [on, src] = await Promise.all([this.json("automation/claude_jobs/clock.json"), this.file("automation/claude_jobs/clock.py")]);
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {timeZone: "America/Los_Angeles", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"}).formatToParts(now).map(x => [x.type, x.value]));
    const day = p.weekday.toLowerCase(), mins = +p.hour * 60 + +p.minute, days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], tomorrow = days[(days.indexOf(day) + 1) % 7], out = [];
    for (const m of src.matchAll(/^    "([a-z-]+)": \((DAILY|\[[^\]]*\]), \[(.*)\]\),/gm)) {
      if (!SOON[m[1]] || !on.on.includes(m[1])) continue;
      const every = m[3].match(/:(\d\d)" for h in range\(([\d, ]+)\)/); let times = [...m[3].matchAll(/"(\d\d):(\d\d)"/g)].map(t => +t[1] * 60 + +t[2]);
      if (every) { const a = every[2].split(",").map(Number), [from, to, step] = a.length === 1 ? [0, a[0], 1] : [a[0], a[1], a[2] || 1]; times = []; for (let h = from; h < to; h += step) times.push(h * 60 + +every[1]); }
      const runs = d => m[2] === "DAILY" || m[2].includes(`"${d}"`);
      const ahead = [...(runs(day) ? times.filter(t => t > mins).map(t => t - mins) : []), ...(runs(tomorrow) ? times.filter(t => t <= mins).map(t => t - mins + 1440) : [])].sort((a, b) => a - b)[0];
      if (ahead !== undefined) out.push({name: SOON[m[1]], ahead});
    }
    return out.sort((a, b) => a.ahead - b.ahead).slice(0, 5).map(x => ({name: x.name, at: Math.floor(now / 6e4) * 6e4 + x.ahead * 6e4}));
  }
  async numbers(now = new Date()) {
    const today = pacific(now), a = "amazon/", [st, ctl, data, shop, done, open, listed] = await Promise.all([this.json(a + "status.json"), this.json(a + "control.json"), this.json(a + "dashboard.json"), this.json(a + "shopify_stats.json"), this.file(a + "black_lane_done.jsonl"), this.json(a + "black_lane_open.json"), this.json(a + "blanket_listed.json")]);
    const day = r => r.date || [r.shopify?.date, r.amazon?.date].filter(Boolean).sort().pop(), count = l => l.filter(r => day(r) === today).length;
    const both = k => ({orders: data.orders[k].orders + shop.orders[k].orders, sales: data.orders[k].sales + shop.orders[k].sales});
    return {lanes: {white: {on: ctl.running, today: st.today === today ? st.listed_today : 0, goal: ctl.per_day}, black: {on: ctl.black_lane.running, today: count([...done.split("\n").filter(l => l.trim()).map(l => JSON.parse(l)), ...Object.values(open)]), goal: ctl.black_lane.sayings_per_day}},
      blankets: count(Object.values(listed)), week: [data.lister.week_used, data.lister.week_budget], shopify: [shop.variants, 50000], orders: {today: both("today"), week: both("last_7_days")}};
  }
}
