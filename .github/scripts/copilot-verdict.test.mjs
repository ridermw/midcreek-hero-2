import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateCopilotVerdict } from "./copilot-verdict.mjs";

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const copilot = { login: "copilot-pull-request-reviewer[bot]", type: "Bot" };
const positiveBody =
  "<!-- ccr-overview-v2 -->\n\n### 🟢 Approval recommended\n\nNo actionable issues were found.";

function review(overrides) {
  return {
    id: 1,
    user: copilot,
    state: "COMMENTED",
    commit_id: HEAD,
    submitted_at: "2026-12-15T00:00:00Z",
    body: positiveBody,
    ...overrides,
  };
}

test("formal Copilot approval on the head passes", () => {
  const result = evaluateCopilotVerdict([review({ state: "APPROVED", body: "" })], HEAD);
  assert.equal(result.state, "success");
});

test("Copilot approval recommended overview on the head passes", () => {
  const result = evaluateCopilotVerdict([review({})], HEAD);
  assert.equal(result.state, "success");
});

test("positive verdict for an older commit does not pass", () => {
  const result = evaluateCopilotVerdict([review({ commit_id: OLD })], HEAD);
  assert.equal(result.state, "pending");
});

test("no Copilot review is pending", () => {
  assert.equal(evaluateCopilotVerdict([], HEAD).state, "pending");
});

test("newer nonpositive Copilot review on the head fails", () => {
  const result = evaluateCopilotVerdict(
    [
      review({ id: 1 }),
      review({
        id: 2,
        submitted_at: "2026-12-15T00:05:00Z",
        body: "<!-- ccr-overview-v2 -->\n\n### 🟡 Changes suggested\n",
      }),
    ],
    HEAD,
  );
  assert.equal(result.state, "failure");
});

test("dismissed Copilot review fails", () => {
  const result = evaluateCopilotVerdict([review({ state: "DISMISSED" })], HEAD);
  assert.equal(result.state, "failure");
});

test("changes requested by Copilot fails", () => {
  const result = evaluateCopilotVerdict([review({ state: "CHANGES_REQUESTED" })], HEAD);
  assert.equal(result.state, "failure");
});

test("lookalike reviewer with copied text is ignored", () => {
  const result = evaluateCopilotVerdict(
    [
      review({ user: { login: "copilot-pull-request-reviewer", type: "User" } }),
      review({ user: { login: "mallory", type: "User" }, state: "APPROVED" }),
    ],
    HEAD,
  );
  assert.equal(result.state, "pending");
});

test("approval recommended text outside the overview heading fails", () => {
  const result = evaluateCopilotVerdict(
    [review({ body: "<!-- ccr-overview-v2 -->\n\nNot Approval recommended here." })],
    HEAD,
  );
  assert.equal(result.state, "failure");
});

test("combined verdict for a shared commit passes only when every PR passes", async () => {
  const { combineVerdicts } = await import("./copilot-verdict.mjs");
  const ok = { state: "success", description: "ok" };
  const wait = { state: "pending", description: "wait" };
  const bad = { state: "failure", description: "bad" };
  assert.equal(combineVerdicts([ok, ok]).state, "success");
  assert.equal(combineVerdicts([ok, wait]).state, "pending");
  assert.equal(combineVerdicts([ok, wait, bad]).state, "failure");
});

test("status is posted only when the verdict changes", async () => {
  const { needsUpdate } = await import("./copilot-verdict.mjs");
  const verdict = { state: "success", description: "ok" };
  assert.equal(needsUpdate(undefined, verdict), true);
  assert.equal(needsUpdate({ state: "success", description: "ok", target_url: "x" }, verdict), false);
  assert.equal(needsUpdate({ state: "pending", description: "ok" }, verdict), true);
});

test("quoted approval heading after a negative overview fails", () => {
  const body =
    "<!-- ccr-overview-v2 -->\n\n### 🟡 Changes recommended\n\n```md\n### 🟢 Approval recommended\n```\n";
  assert.equal(evaluateCopilotVerdict([review({ body })], HEAD).state, "failure");
});
