/**
 * Studio hero batch: renders a team's cars through the live `render-studio-hero` edge function, ONE CAR AT A TIME,
 * signed in as a member of that team (owner or admin), exactly as Fleet → Photos → "Render studio photo" would.
 *
 * Each car gets at most 3 renders (the function's own cap, counted over its jobs, so earlier renders count). A render
 * that passes the review becomes the car's hero; the photo that was the hero stays on the car (moved down), so a run
 * can be undone with --undo. Every render is a paid image call: nothing is rendered without --apply and a
 * --max-renders budget for the whole run.
 *
 * Usage (bun, from the repository root):
 *   bun scripts/studio/render-fleet-heroes.ts --project <ref> --anon-key <publishable key> --team <team uuid> [cars] [options]
 *     cars:      --cars <id,id,...>  (default: every car on the team)
 *     --apply                     render (without it: plan only — what would be rendered, registered or skipped)
 *     --max-renders <n>           required with --apply: most render calls that may use a render, whole run
 *     --register-image-url        a car with no photo row: register its listing image (vehicles.image_url) as its hero row first
 *     --use-generated-images      ... also when that image came from the old text-to-image generator (demo cars only)
 *     --rerender                  also render cars whose hero is already a studio render
 *     --min-rate <n>              skip cars listed under $n/day (default 100: the $2 test listings)
 *     --log <file.jsonl>          run log (default ~/studio-batch-logs/<project>-<time>.jsonl); keep it for --undo
 *     --email <address>           sign in as this team member (password asked for, never echoed)
 *   bun scripts/studio/render-fleet-heroes.ts --project <ref> --anon-key <key> --undo <file.jsonl> [--apply]
 *     puts back the hero each passed car had before the run(s) in the log, hides those renders, removes rows the
 *     run registered. Without --apply it only prints what it would change.
 *
 * Sign-in: --email (password typed at the prompt), --otp with --email (a one-time code is emailed), or an access
 * token in STUDIO_ACCESS_TOKEN. The password and token are never printed or logged.
 * The log holds car ids and photo URLs of that team: keep it outside the repository (this repository is public).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  carLabel,
  classifyReply,
  DEFAULT_MIN_RATE,
  MAX_ATTEMPTS,
  nextStep,
  planCar,
  registrationRow,
  undoPlan,
  type BatchCar,
  type CarLogEntry,
  type CarOutcome,
  type CarPlan,
  type RenderReplyBody,
} from "./studioBatch.ts";

// ---- arguments -------------------------------------------------------------------------------------------------

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
function opt(name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  if (!v || v.startsWith("--")) fail(`--${name} needs a value`);
  return v;
}
function fail(message: string): never {
  console.error(`render-fleet-heroes: ${message}`);
  process.exit(2);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const project = opt("project") ?? fail("--project <project ref> is required (the project the cars live in)");
if (!/^[a-z0-9]{20}$/.test(project)) fail("--project must be a Supabase project ref (20 lowercase letters and digits)");
const SUPABASE_URL = `https://${project}.supabase.co`;
const ANON_KEY = opt("anon-key") ?? process.env.SUPABASE_ANON_KEY ?? fail("--anon-key (the project's public anon/publishable key) is required");
const APPLY = flag("apply");
const undoLog = opt("undo");
const team = undoLog ? null : (opt("team") ?? fail("--team <team uuid> is required"));
if (team && !UUID.test(team)) fail("--team must be a uuid");
const carIds = opt("cars")?.split(",").map((s) => s.trim()).filter(Boolean) ?? null;
if (carIds?.some((id) => !UUID.test(id))) fail("--cars takes car ids (uuids), comma separated");
const maxRendersText = opt("max-renders");
const maxRenders = maxRendersText === undefined ? null : Number(maxRendersText);
if (maxRenders !== null && (!Number.isInteger(maxRenders) || maxRenders < 1)) fail("--max-renders must be a whole number from 1");
if (APPLY && !undoLog && maxRenders === null) fail("--apply needs --max-renders <n>: every render is a paid call");
const minRate = opt("min-rate") === undefined ? DEFAULT_MIN_RATE : Number(opt("min-rate"));
if (!Number.isFinite(minRate) || minRate < 0) fail("--min-rate must be a number");
const planOptions = {
  minRate,
  registerImageUrl: flag("register-image-url"),
  useGeneratedImages: flag("use-generated-images"),
  rerender: flag("rerender"),
};
if (planOptions.useGeneratedImages && !planOptions.registerImageUrl) fail("--use-generated-images only applies with --register-image-url");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const logPath = resolve(opt("log") ?? join(homedir(), "studio-batch-logs", `${project}-${stamp}.jsonl`));
if (logPath.startsWith(resolve(process.cwd()) + "/") && !flag("log-in-repo")) {
  fail(`the log names the team's cars: write it outside the repository (got ${logPath})`);
}

const CALL_TIMEOUT_MS = 180_000;
const OUTAGE_PAUSE_MS = 20_000;

// ---- sign-in ---------------------------------------------------------------------------------------------------

function promptLine(question: string, hidden = false): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) fail("sign-in needs a terminal (or STUDIO_ACCESS_TOKEN)");
  process.stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((done) => {
    let text = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") { stdin.setRawMode(false); process.stdout.write("\n"); process.exit(130); }
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          done(text);
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (text.length) { text = text.slice(0, -1); if (!hidden) process.stdout.write("\b \b"); }
          continue;
        }
        text += ch;
        if (!hidden) process.stdout.write(ch);
      }
    };
    stdin.on("data", onData);
  });
}

interface Session { client: SupabaseClient; userId: string; token: () => Promise<string> }

async function signIn(): Promise<Session> {
  const envToken = process.env.STUDIO_ACCESS_TOKEN?.trim();
  if (envToken) {
    const client = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${envToken}` } },
    });
    const { data, error } = await client.auth.getUser(envToken);
    if (error || !data.user) fail("STUDIO_ACCESS_TOKEN was not accepted by this project");
    return { client, userId: data.user.id, token: async () => envToken };
  }
  const client = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: true } });
  const email = opt("email") ?? (await promptLine("Team member email: "));
  if (flag("otp")) {
    const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    if (error) fail(`could not send a sign-in code: ${error.message}`);
    const code = (await promptLine("Code from the email: ")).trim();
    const { error: vErr } = await client.auth.verifyOtp({ email, token: code, type: "email" });
    if (vErr) fail(`sign-in code not accepted: ${vErr.message}`);
  } else {
    const password = await promptLine(`Password for ${email} (not shown): `, true);
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) fail(`sign-in failed: ${error.message}`);
  }
  const { data } = await client.auth.getSession();
  if (!data.session) fail("sign-in gave no session");
  return {
    client,
    userId: data.session.user.id,
    token: async () => {
      const { data: s } = await client.auth.getSession();
      if (!s.session) fail("the session ended; sign in again and rerun (cars already done are skipped)");
      return s.session.access_token;
    },
  };
}

// ---- reads -----------------------------------------------------------------------------------------------------

function must<T>(what: string, res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) fail(`${what}: ${res.error.message}`);
  return res.data as T;
}

async function loadCars(db: SupabaseClient, teamId: string, ids: string[] | null): Promise<BatchCar[]> {
  let q = db.from("vehicles")
    .select("id, year, make, model, current_rate, image_url, archived_at, trashed_at")
    .eq("team_id", teamId)
    .order("current_rate", { ascending: false });
  if (ids) q = q.in("id", ids);
  const vehicles = must("reading the team's cars", await q) as Array<Omit<BatchCar, "photos" | "liveJobs">>;
  if (ids) {
    const missing = ids.filter((id) => !vehicles.some((v) => v.id === id));
    if (missing.length) fail(`not cars of this team (or not visible to you): ${missing.join(", ")}`);
  }
  const vids = vehicles.map((v) => v.id);
  if (!vids.length) return [];
  const photos = must("reading photos", await db.from("vehicle_photos")
    .select("id, vehicle_id, url, source, photo_type, original_filename").in("vehicle_id", vids)) as Array<BatchCar["photos"][number] & { vehicle_id: string }>;
  const jobs = must("reading render jobs", await db.from("hero_render_jobs")
    .select("vehicle_id").in("vehicle_id", vids).is("archived_at", null)) as Array<{ vehicle_id: string }>;
  return vehicles.map((v) => ({
    ...v,
    photos: photos.filter((p) => p.vehicle_id === v.id),
    liveJobs: jobs.filter((j) => j.vehicle_id === v.id).length,
  }));
}

async function heroState(db: SupabaseClient, vehicleId: string) {
  const car = must("reading the car", await db.from("vehicles").select("image_url").eq("id", vehicleId).single()) as { image_url: string | null };
  const hero = must("reading the hero", await db.from("vehicle_photos").select("id").eq("vehicle_id", vehicleId).eq("photo_type", "hero").limit(1)) as Array<{ id: string }>;
  return { imageUrl: car.image_url, heroPhotoId: hero[0]?.id ?? null };
}

async function liveJobCount(db: SupabaseClient, vehicleId: string): Promise<number> {
  const { count, error } = await db.from("hero_render_jobs").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).is("archived_at", null);
  if (error) fail(`reading render jobs: ${error.message}`);
  return count ?? 0;
}

// ---- log -------------------------------------------------------------------------------------------------------

function log(entry: Record<string, unknown>) {
  appendFileSync(logPath, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
}

/** Only the reply fields the runner uses: no prompt text, no image data. */
function replySummary(body: RenderReplyBody | null) {
  if (!body) return null;
  const { success, error, reason, qcFailed, escalated, reviewPending, paintConflict, failures, attemptsUsed, attemptsRemaining, imageUrl, photoId, detail } = body;
  return { success, error, reason, qcFailed, escalated, reviewPending, paintConflict, failures, attemptsUsed, attemptsRemaining, imageUrl, photoId, detail };
}

// ---- one call --------------------------------------------------------------------------------------------------

async function callRender(session: Session, vehicleId: string): Promise<{ status: number; body: RenderReplyBody | null; ms: number }> {
  const started = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CALL_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/render-studio-hero`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await session.token()}`, apikey: ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId }),
      signal: ctl.signal,
    });
    const text = await res.text();
    let body: RenderReplyBody | null = null;
    try { body = JSON.parse(text); } catch { body = { error: text.slice(0, 200) }; }
    return { status: res.status, body, ms: Date.now() - started };
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "AbortError";
    return { status: 0, body: { error: timedOut ? `no reply after ${CALL_TIMEOUT_MS / 1000} s` : `network error: ${(e as Error).message}` }, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- batch -----------------------------------------------------------------------------------------------------

interface CarResult { label: string; outcome: CarOutcome | "skipped" | "stopped"; renders: number; note: string }

async function renderCar(
  session: Session,
  car: BatchCar,
  plan: Exclude<CarPlan, { action: "skip" }>,
  teamId: string,
  budget: { left: number },
): Promise<{ result: CarResult; stopBatch: boolean }> {
  const db = session.client;
  const label = carLabel(car);
  const before = await heroState(db, car.id);
  let registeredPhotoId: string | null = null;
  const finish = async (outcome: CarResult["outcome"], renders: number, note: string, stopBatch = false) => {
    const after = outcome === "pass" ? await heroState(db, car.id) : undefined;
    const entry: CarLogEntry & Record<string, unknown> = { type: "car", vehicleId: car.id, label, outcome, renders, note, before, after, registeredPhotoId };
    log(entry);
    return { result: { label, outcome, renders, note }, stopBatch };
  };

  if (plan.action === "register_then_render") {
    const row = registrationRow(car, session.userId, teamId, new Date().toISOString());
    const inserted = await db.from("vehicle_photos").insert(row).select("id").single();
    if (inserted.error || !inserted.data) return finish("fail", 0, `could not register the listing image: ${inserted.error?.message ?? "no row"}`);
    registeredPhotoId = (inserted.data as { id: string }).id;
    log({ type: "registered", vehicleId: car.id, photoId: registeredPhotoId, url: car.image_url });
  }

  let jobs = await liveJobCount(db, car.id);
  const jobsAtStart = jobs;
  let noRenderRetries = 0;
  let lastNote = "";
  for (;;) {
    if (jobs >= MAX_ATTEMPTS) return finish("escalated", jobs - jobsAtStart, lastNote || "no renders left");
    if (budget.left <= 0) return finish("stopped", jobs - jobsAtStart, "render budget for this run used up", true);
    process.stdout.write(`    render ${jobs + 1} of ${MAX_ATTEMPTS} … `);
    const { status, body, ms } = await callRender(session, car.id);
    const jobsAfter = await liveJobCount(db, car.id);
    const used = Math.max(0, jobsAfter - jobs);
    budget.left -= used;
    jobs = jobsAfter;
    const reply = classifyReply(status, body);
    log({ type: "call", vehicleId: car.id, status, ms, rendersUsed: used, reply: replySummary(body), kind: reply.kind });
    lastNote = reply.kind === "pass" ? "promoted to hero"
      : reply.kind === "qc_failed" || reply.kind === "escalated" ? `review: ${reply.failures.join(", ") || "failed"}`
      : "error" in reply ? reply.error : "";
    console.log(`${reply.kind} (${Math.round(ms / 1000)} s${used ? "" : ", no render used"})${lastNote && reply.kind !== "pass" ? ` — ${lastNote}` : ""}`);
    if (status === 0) {
      // No reply: the function may still be working on a render it reserved. Never send a second one blindly.
      return finish("fail", jobs - jobsAtStart, `${lastNote}; check the car's renders before running it again`);
    }
    const next = nextStep(reply, MAX_ATTEMPTS - jobs, noRenderRetries);
    if (next.step === "done") return finish(next.outcome, jobs - jobsAtStart, lastNote);
    if (next.step === "stop_batch") return finish("stopped", jobs - jobsAtStart, lastNote, true);
    if (next.step === "retry_after_pause") { noRenderRetries++; await sleep(OUTAGE_PAUSE_MS); }
  }
}

async function runBatch(session: Session, teamId: string) {
  const db = session.client;
  const member = must("reading your team role", await db.from("team_members").select("role").eq("team_id", teamId).eq("user_id", session.userId).maybeSingle()) as { role: string } | null;
  if (!member || !["owner", "admin"].includes(member.role)) fail("sign in as an owner or admin of this team");
  const teamRow = must("reading the team", await db.from("teams").select("studio_hero_opt_out").eq("id", teamId).single()) as { studio_hero_opt_out: boolean | null };
  if (teamRow.studio_hero_opt_out) fail("studio renders are turned off for this team");

  const cars = await loadCars(db, teamId, carIds);
  const plans = cars.map((car) => ({ car, plan: planCar(car, planOptions) }));
  const todo = plans.filter((p) => p.plan.action !== "skip");
  console.log(`\nProject ${project} · signed in as team ${member.role} · ${cars.length} cars · ${todo.length} to render · log ${logPath}\n`);
  for (const { car, plan } of plans) {
    const what = plan.action === "skip" ? `skip: ${plan.reason}`
      : `${plan.action === "register_then_render" ? "register listing image, then render" : "render"} (${plan.rendersLeft} of ${MAX_ATTEMPTS} renders left)`;
    console.log(`  ${carLabel(car).padEnd(38)} ${what}`);
  }
  if (!APPLY) {
    console.log(`\nPlan only: nothing was registered or rendered. Add --apply --max-renders <n> to render (each render is a paid call; ${todo.length} cars need between ${todo.length} and ${todo.reduce((n, t) => n + (t.plan.action === "skip" ? 0 : t.plan.rendersLeft), 0)} renders).`);
    return;
  }

  mkdirSync(dirname(logPath), { recursive: true });
  log({ type: "run", project, team: teamId, user: session.userId, role: member.role, cars: todo.map((t) => t.car.id), maxRenders, options: planOptions });
  const budget = { left: maxRenders! };
  const results: CarResult[] = [];
  for (const { car, plan } of plans) {
    if (plan.action === "skip") {
      results.push({ label: carLabel(car), outcome: "skipped", renders: 0, note: plan.reason });
      log({ type: "car", vehicleId: car.id, label: carLabel(car), outcome: "skipped", renders: 0, note: plan.reason });
      continue;
    }
    console.log(`\n${carLabel(car)}`);
    const { result, stopBatch } = await renderCar(session, car, plan, teamId, budget);
    results.push(result);
    if (stopBatch) {
      console.log(`\nStopped: ${result.note}. Cars after this one were not started; rerun to continue (done cars are skipped).`);
      break;
    }
  }

  const count = (o: CarResult["outcome"]) => results.filter((r) => r.outcome === o).length;
  const used = maxRenders! - budget.left;
  console.log(`\nResult: ${count("pass")} pass · ${count("fail")} fail · ${count("escalated")} escalated · ${count("waiting")} waiting · ${count("stopped")} stopped · ${count("skipped")} skipped · ${used} renders used`);
  for (const r of results) if (r.outcome !== "skipped") console.log(`  ${r.outcome.padEnd(9)} ${r.label.padEnd(38)} ${r.renders} render(s)  ${r.outcome === "pass" ? "" : r.note}`);
  log({ type: "summary", pass: count("pass"), fail: count("fail"), escalated: count("escalated"), waiting: count("waiting"), stopped: count("stopped"), skipped: count("skipped"), rendersUsed: used });
  console.log(`\nLog: ${logPath} (undo: --undo ${logPath})`);
}

async function runUndo(session: Session, file: string) {
  const db = session.client;
  const entries = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) as CarLogEntry[];
  const actions = undoPlan(entries);
  console.log(`\n${actions.length} change(s) to undo the run(s) in ${file}${APPLY ? "" : " (plan only; add --apply)"}`);
  for (const a of actions) console.log(`  ${a.action.padEnd(18)} car ${a.vehicleId}`);
  if (!APPLY) return;
  for (const a of actions) {
    const res = a.action === "restore_hero"
      // Setting the old photo as hero demotes the render (trigger) and puts the old URL back on the car (trigger).
      ? await db.from("vehicle_photos").update({ photo_type: "hero", display_order: 0, is_visible: true }).eq("id", a.photoId).eq("vehicle_id", a.vehicleId).select("id")
      : a.action === "restore_image_url"
      ? await db.from("vehicle_photos").update({ photo_type: "exterior", is_visible: false }).eq("id", a.renderPhotoId).eq("vehicle_id", a.vehicleId).select("id")
      : await db.from("vehicle_photos").delete().eq("id", a.photoId).eq("vehicle_id", a.vehicleId).select("id");
    if (res.error || !res.data?.length) fail(`${a.action} on car ${a.vehicleId}: ${res.error?.message ?? "row not found or not allowed"}`);
    if (a.action === "restore_hero") {
      const hide = await db.from("vehicle_photos").update({ is_visible: false }).eq("id", a.renderPhotoId).eq("vehicle_id", a.vehicleId);
      if (hide.error) fail(`hiding the render on car ${a.vehicleId}: ${hide.error.message}`);
    }
    if (a.action === "restore_image_url") {
      const car = await db.from("vehicles").update({ image_url: a.imageUrl }).eq("id", a.vehicleId).select("id");
      if (car.error || !car.data?.length) fail(`putting the image back on car ${a.vehicleId}: ${car.error?.message ?? "not allowed"}`);
    }
    console.log(`  done ${a.action} car ${a.vehicleId}`);
  }
}

const session = await signIn();
if (undoLog) await runUndo(session, resolve(undoLog));
else await runBatch(session, team!);
process.exit(0);
