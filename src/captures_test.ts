import { assertEquals, assertThrows } from "@std/assert";
import { planCapture } from "./captures.ts";
Deno.test("Replay is idempotent and keeps the earliest evidence", () => {
  assertEquals(planCapture(20, "a", "a", 30, "b"), "skip");
  assertEquals(planCapture(20, "b", "a", 30, "b"), "move");
  assertEquals(planCapture(20, "c", "a", 30, "b"), "insert");
  assertEquals(planCapture(30, "b", "a", 30, "b"), "skip");
  assertThrows(() => planCapture(30, "x", "a", 30, "b"));
  assertEquals(planCapture(40, "c", "b", undefined, undefined), "insert");
});
