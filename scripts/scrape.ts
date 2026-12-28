#!/usr/bin/env -S deno run --allow-net --allow-read --allow-write --allow-run=git,gh --allow-env=SCRAPER_NAME
//
// One scrape: fetch the CMTEB status page, publish the snapshot plus its postprocessed
// artifacts to origin/main, then record this scraper's heartbeat for the health workflow.
//
//   SCRAPER_NAME=HOME_BOX deno task scrape
//
// Runs on a scraper machine every 15 minutes, never on GitHub Actions: CMTEB blocks
// GitHub's IP ranges (ADR 0004). The machine needs push access to the repo and a gh login
// allowed to write repository variables.
//
// The heartbeat is written only after the snapshot is safely on main, so a scraper that
// can fetch but not push still reads as down.

import { postprocess } from "../postprocess.ts";
import { SOURCE_URL } from "../src/current_json.ts";
import { HEARTBEAT_PREFIX } from "../src/health.ts";

import { publish } from "./publish.ts";

const FETCH_TIMEOUT_MS = 60_000;

const name = Deno.env.get("SCRAPER_NAME") ?? "";
if (!/^[A-Za-z0-9_]+$/.test(name)) {
  throw new Error("Set SCRAPER_NAME to this scraper's name (letters, digits, underscores).");
}

// Each file stays on disk until the entire batch has reached main and its heartbeat was accepted.
const queue = Deno.args[0] ?? "../pending-" + name;
await Deno.mkdir(queue, { recursive: true });
if (!Deno.args.length) {
  const epoch = Math.floor(Date.now() / 1000);
  const response = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error("CMTEB HTTP " + response.status);
  const html = await response.text();
  if (!html.trim()) throw new Error("Empty CMTEB response");
  const file = queue + "/" + epoch + ".html";
  await Deno.writeTextFile(file + ".tmp", html);
  await Deno.rename(file + ".tmp", file);
}
const pending: string[] = [];
for await (const f of Deno.readDir(queue)) {
  if (f.isFile && /^\d{10}\.html$/.test(f.name)) pending.push(f.name);
}
pending.sort();
if (!pending.length) throw new Error("No queued captures");
const fetchedAt = new Date(Number(pending.at(-1)!.slice(0, 10)) * 1000).toISOString();
const pushed = await publish(`Scrape: latest data (${fetchedAt})`, async () => {
  for (const file of pending) {
    const html = await Deno.readTextFile(queue + "/" + file);
    if (!html.trim()) throw new Error("Empty capture " + file);
    await postprocess(Number(file.slice(0, 10)), html);
  }
});
console.log(pushed ? "Published." : "Nothing changed.");

const variable = HEARTBEAT_PREFIX + name.toUpperCase();
const gh = await new Deno.Command("gh", {
  args: ["variable", "set", variable, "--body", fetchedAt],
}).output();
if (!gh.success) throw new Error(`gh variable set ${variable} failed`);
console.log(`${variable}=${fetchedAt}`);

for (const file of pending) await Deno.remove(queue + "/" + file);
