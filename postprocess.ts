// Postprocess step of each scrape (scripts/scrape.ts), run on the freshly fetched snapshot.
// Thin orchestrator: skips all writes when the snapshot is unchanged, otherwise appends
// the scrape's structured artifacts, then regenerates the README from the pure module.

import { planCapture } from "./src/captures.ts";
import { generateReadme } from "./src/readme.ts";
import { bucharestTimestamp } from "./src/clock.ts";
import {
  appendPayload,
  type CsvValue,
  formatRow,
  monthFile,
  OBSERVATION_HEADER,
  OBSERVATIONS_DIR,
  parseRows,
  SNAPSHOT_LOG_HEADER,
  SNAPSHOTS_DIR,
} from "./src/csv.ts";
import { buildArtifacts, SNAPSHOT_PATH } from "./src/snapshot.ts";
import { parseSnapshot } from "./src/parser.ts";
import {
  ACTIVE_EPISODES_PATH,
  parsePredictionContext,
  type PredictionContext,
  RATES_PATH,
} from "./src/on_time.ts";

// The daily derive pass refreshes the rate files; until it has run (or if a deploy skew
// left them malformed) current.json simply omits the on-time fields.
async function readPredictionContext(): Promise<PredictionContext | null> {
  try {
    return parsePredictionContext(
      await Deno.readTextFile(RATES_PATH),
      await Deno.readTextFile(ACTIVE_EPISODES_PATH),
    );
  } catch {
    return null;
  }
}

const ROOT = "data/captures";
const timestamp = (epoch: number) => bucharestTimestamp(new Date(epoch * 1000));
function pathFor(epoch: number) {
  return ROOT + "/" + timestamp(epoch).slice(0, 7) + "/" + epoch + ".html";
}

async function readOrEmpty(path: string) {
  try {
    return await Deno.readTextFile(path);
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) return "";
    throw e;
  }
}

// Count from the end so duplicate wall times during the DST transition stay in UTC order.
async function updateMonth(
  ts: string,
  later: number,
  replace: boolean,
  log: CsvValue[][],
  obs: CsvValue[][],
) {
  const logFile = monthFile(SNAPSHOTS_DIR, ts);
  const obsFile = monthFile(OBSERVATIONS_DIR, ts);
  const text = await readOrEmpty(logFile);
  if (!later) {
    await Deno.writeTextFile(logFile, appendPayload(!!text, SNAPSHOT_LOG_HEADER, log), {
      append: true,
    });
    const exists = await Deno.stat(obsFile).then(() => true).catch((e) => {
      if (e instanceof Deno.errors.NotFound) return false;
      throw e;
    });
    const data = appendPayload(exists, OBSERVATION_HEADER, obs);
    if (data) await Deno.writeTextFile(obsFile, data, { append: true });
    return;
  }
  const logs = parseRows(text);
  const observations = parseRows(await readOrEmpty(obsFile));
  const index = logs.length - later;
  if (index < 1 || (replace && logs[index][0] !== ts)) throw new Error("Capture log mismatch");
  const count = (rows: string[][]) => rows.reduce((n, r) => n + Number(r[2]), 0);
  const offset = observations.length - count(logs.slice(index));
  if (count(logs.slice(1)) !== observations.length - 1) {
    throw new Error("Observation count mismatch");
  }
  const remove = replace ? Number(logs[index][2]) : 0;
  observations.splice(offset, remove, ...obs.map((r) => r.map(String)));
  logs.splice(index, Number(replace), ...log.map((r) => r.map(String)));
  await Deno.writeTextFile(logFile, logs.map(formatRow).join(""));
  await Deno.writeTextFile(obsFile, observations.map(formatRow).join(""));
}

export async function postprocess(epoch: number, html: string) {
  const times: number[] = [];
  for await (const month of Deno.readDir(ROOT)) {
    if (!month.isDirectory) continue;
    for await (const file of Deno.readDir(ROOT + "/" + month.name)) {
      if (/^\d{10}\.html$/.test(file.name)) times.push(Number(file.name.slice(0, 10)));
    }
  }
  times.sort((a, b) => a - b);
  const i = times.findIndex((t) => t >= epoch);
  const next = i < 0 ? undefined : times[i];
  const prev = i < 0 ? times.at(-1) : times[i - 1];
  if (prev === undefined && next !== epoch) throw new Error("Capture predates archive boundary");
  const plan = planCapture(
    epoch,
    html,
    prev === undefined ? undefined : await Deno.readTextFile(pathFor(prev)),
    next,
    next === undefined ? undefined : await Deno.readTextFile(pathFor(next)),
  );
  if (plan === "skip") return;
  const ts = timestamp(epoch);
  const live = next === undefined || (plan === "move" && next === times.at(-1));
  const a = buildArtifacts(html, ts, parseSnapshot, live ? await readPredictionContext() : null);
  const laterInMonth = (t: number) =>
    times.filter((x) => x >= t && timestamp(x).slice(0, 7) === timestamp(t).slice(0, 7)).length;
  if (plan === "move" && next !== undefined) {
    await updateMonth(timestamp(next), laterInMonth(next), true, [], []);
    await Deno.remove(pathFor(next));
    times.splice(i, 1);
  }
  await Deno.mkdir(ROOT + "/" + ts.slice(0, 7), { recursive: true });
  await Deno.writeTextFile(pathFor(epoch), html);
  await updateMonth(ts, laterInMonth(epoch), false, [a.logRow], a.observations);
  console.log(ts, a.status, a.observations.length, "observations");
  if (!live) return;
  await Deno.writeTextFile(SNAPSHOT_PATH, html);
  await Deno.writeTextFile("data/current.json", a.currentJson);
  // Generate README. It must render correctly even when derive has never run, so
  // outage-map years are discovered from the images/ listing rather than from derive's
  // own state.
  console.log("Generating README.md...");
  const imageFiles: string[] = [];
  for await (const entry of Deno.readDir("images")) {
    if (entry.isFile) imageFiles.push(entry.name);
  }
  const readme = generateReadme(imageFiles);
  await Deno.writeTextFile("README.md", readme);

  console.log("Done!");
}
