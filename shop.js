// Reads the shop's private GitHub project and carries out the owner's decisions there. No shop data lives in this file.
const API = "https://api.github.com";
const LABELS = {"blanket-review": "Blanket", "mug-review": "Mug"}, FIX = "Fix asked by the owner for";
const box = () => /^- \[([ xX])\] (Approve|Reject|Hold) `([a-z0-9-]+)`[ \t]*(?=\r?$)/gm;
export const LANES = {   // name, and the one true/false it changes in the settings file
  white: ["White mugs", /^( "running": )(true|false)/m, c => c],
  black: ["Black mugs", /^( "black_lane": \{\s*"running": )(true|false)/m, c => c.black_lane]};
const JOBS = {"Amazon bulk lister": "Listing mugs", "Black mug lane": "Listing black mugs", "Shopify catalogue sync": "Copying listings to Shopify", "Shopify lifestyle photos": "Shopify photos",
  "Publish approved blanket": "Publishing a blanket", "Approve daily blankets": "Saving your blanket decisions", "Amazon learning runner": "Checking what sells", "Amazon dashboard data": "Updating the numbers",
  "Free illustrations (FLUX on the owner's PC)": "Drawing on your PC", "Amazon daily health check": "Amazon health check", "Amazon trademark screen": "Trademark check", "Amazon handling time": "Checking 5-day handling", "Shopify storefront": "Shopify store upkeep"};
const QUIET = ["GEEKOM clock", "GEEKOM disk space", "POD automation"];
const SOON = {"lister-kickoff": "First mugs of the day", "review-lane": "Mug review", "funny-writer": "Writing new sayings", "daily-review": "Daily quality review", "shirt-writer": "Writing shirts",
  "market-scan": "Market scan", "weekly-review": "Weekly sales review", "handling-time": "Checking 5-day handling", "blanket-director": "Picking blanket art", "black-lane": "Next black mugs"};
export class Problem extends Error {}
const wait = ms => new Promise(r => setTimeout(r, ms));
const b64 = t => { let s = ""; for (const b of new TextEncoder().encode(t)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = t => new TextDecoder("utf-8", {ignoreBOM: true}).decode(Uint8Array.from(atob(t.replace(/\s/g, "")), c => c.charCodeAt(0)));
const pacific = d => new Intl.DateTimeFormat("en-CA", {timeZone: "America/Los_Angeles"}).format(d);

export class Shop {
  constructor(key, repo) { this.key = key; this.repo = repo; }
  async call(path, {method = "GET", body, raw} = {}) {
    let r;
    try { r = await fetch(API + path, {method, cache: "no-store", headers: {Authorization: "Bearer " + this.key, Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}, body: body && JSON.stringify(body)}); }
    catch { throw new Problem("No connection. Check your signal and try again."); }
    if (r.ok) return raw ? r.blob() : r.json();
    const e = new Problem(r.status === 401 ? "GitHub no longer accepts this key. Make a new one." : r.status === 429 || r.headers.get("x-ratelimit-remaining") === "0" ? "GitHub asked for a short break. Try again in a few minutes."
      : r.status === 403 || r.status === 404 ? "This key isn't allowed to do that." : `GitHub answered with an error (${r.status}).`);
    e.status = r.status; throw e;
  }
  on(path, o) { return this.call(`/repos/${this.repo}/${path}`, o); }
  blob(path, ref = "main") { return this.on(`contents/${path}?ref=${ref}`, {raw: true}); }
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
      if (mine.length === 1 && mine[0] === choice) return choice === "Reject" ? "Rejected. It won't be listed." : d.kind === "Blanket" ? "Approved. It's being listed on Shopify and Amazon now." : "Approved. Claude will list it next.";
      const other = choice === "Approve" ? "Reject" : "Approve";
      if (mine.includes(other)) throw new Problem(`You already chose ${other} for this one.`);
      await this.on(`issues/${i.number}`, {method: "PATCH", body: {body: i.body.replace(box(), (all, m, what, slug) => slug === d.slug ? `- [${what === choice ? "x" : " "}] ${what} \`${slug}\`` : all)}});
      await wait(1500);
    }
    throw new Problem("Couldn't save the choice. Please tap again.");
  }
  async fix(d, words) {
    const note = words.trim().replace(/\s+/g, " ").slice(0, 1000).replaceAll("@", "@\u200b"); if (!note) throw new Problem("Write what to fix first.");
    const i = await this.review(d); await this.on(`issues/${i.number}/comments`, {method: "POST", body: {body: `${FIX} \`${d.slug}\`: ${note}`}});
    return "Saved your note. It stays unlisted until you approve the fixed version.";
  }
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
  async designs() {
    const out = [];
    for (const [label, kind] of Object.entries(LABELS)) for (const i of await this.on(`issues?labels=${label}&state=open&per_page=10`)) {
      const notes = i.comments ? (await this.on(`issues/${i.number}/comments?per_page=100`)).map(c => c.body) : [];
      for (const part of (i.body || "").split(/^---\s*$/m).slice(1)) {
        const boxes = [...part.matchAll(box())]; if (!boxes.length) continue;
        const slug = boxes[0][3], lines = part.split("\n").map(l => l.trim()).filter(Boolean), asked = notes.filter(n => n.startsWith(`${FIX} \`${slug}\`: `)).pop();
        out.push({slug, kind, issue: i.number, price: i.body.match(/\$\d+(?:\.\d\d)?/)?.[0] || "", words: lines[0].replace(/^#+\s*/, ""), title: lines[1] || "", quality: (lines.find(l => l.startsWith("Print quality:")) || "").replace("Print quality: ", ""),
          choice: boxes.find(b => b[1] !== " ")?.[2] || "", fix: asked ? asked.slice(asked.indexOf(": ") + 2) : "",
          pics: [...part.matchAll(/!\[([a-z-]+)\]\(https:\/\/github\.com\/[^)]*?\/blob\/art-generated\/([^)?]+)/g)].map(m => [m[1], m[2]])});
      }
    }
    return out;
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
    return {running, trouble};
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
