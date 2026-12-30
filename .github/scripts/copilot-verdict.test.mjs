import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateCopilotVerdict, syncVerdicts } from "./copilot-verdict.mjs";

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const copilot = { login: "copilot-pull-request-reviewer[bot]", type: "Bot" };
const positiveBody =
  "<!-- ccr-overview-v2 -->\n\n### 🟢 Approval recommended\n\nNo actionable issues were found.";
const advisoryBody = [
  "<!-- ccr-overview-v2 -->",
  "### 🔵 Needs a closer look",
  "Check the renderer on representative devices.",
  "**No open issues** 🎉",
  "<details>\n<summary><strong>1 resolved since last review</strong></summary>\n</details>",
].join("\n\n");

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

test("a clean closer-look overview passes and identifies the review to follow up", () => {
  const result = evaluateCopilotVerdict([review({ id: 123, body: advisoryBody })], HEAD);
  assert.equal(result.state, "success");
  assert.equal(result.advisoryId, 123);
  assert.doesNotMatch(result.description, /approv/i);
});

test("No new issues also clears a Requires a closer look review", () => {
  const body = advisoryBody.replace("Needs", "Requires").replace("No open issues** 🎉", "No new issues**")
    .replaceAll("\n", "\r\n");
  const result = evaluateCopilotVerdict([review({ body })], HEAD);
  assert.equal(result.state, "success");
  assert.match(result.description, /no new issues/i);
});

test("an explicit No new issues verdict passes without scheduling an advisory", () => {
  for (const headline of ["### 🟢 No new issues", "**No new issues**", "**No open issues** 🎉"]) {
    const body = "<!-- ccr-overview-v2 -->\n\n" + headline;
    const result = evaluateCopilotVerdict([review({ body })], HEAD);
    assert.equal(result.state, "success", headline);
    assert.equal(result.advisoryId, undefined);
  }
});

test("quoted, missing or contradicted issue summaries do not clear an advisory", () => {
  const badge = "**No open issues** 🎉";
  for (const replacement of [
    "",
    `> ${badge}`,
    `    ${badge}`,
    `\`\`\`md\n${badge}\n\`\`\``,
    `<details>\n${badge}\n</details>`,
    `### Example\n${badge}`,
    "**No new issues**\n\n<details open>\n<summary><strong>2 open issues</strong></summary>",
  ]) {
    const body = advisoryBody.replace(badge, replacement);
    assert.equal(evaluateCopilotVerdict([review({ body })], HEAD).state, "failure", replacement);
  }
});

test("quoted issue counts do not override approval or hide real findings", () => {
  const summary = "<summary><strong>1 open issue</strong></summary>";
  for (const example of [
    `> ${summary}`,
    `    ${summary}`,
    `\`\`\`${summary}\`\`\``,
    `\`\`\`html\n${summary}\n\`\`\``,
    `~~~html\n${summary}\n~~~`,
  ]) {
    const body = `${positiveBody}\n\n${example}`;
    assert.equal(evaluateCopilotVerdict([review({ body })], HEAD).state, "success", example);
    const withFinding = `${body}\n\n${summary}`;
    assert.equal(evaluateCopilotVerdict([review({ body: withFinding })], HEAD).state, "failure", example);
  }
});

test("a positive heading or badge cannot outweigh an explicit count of new or open findings", () => {
  for (const summary of [
    "<details open><summary><strong>1 open issue</strong></summary>",
    "<summary>2 new issues</summary>",
    "<summary>\n<strong>1 open issue</strong>\n</summary>",
    "**3 new issues**",
  ]) {
    for (const overview of [positiveBody, advisoryBody]) {
      const result = evaluateCopilotVerdict([review({ body: overview + "\n" + summary })], HEAD);
      assert.equal(result.state, "failure", summary);
      assert.equal(result.advisoryId, undefined);
    }
  }
});

test("the newest review wins even if an earlier clean advisory is quoted", () => {
  const body = "<!-- ccr-overview-v2 -->\n\n### 🟡 Changes recommended\n\n" + advisoryBody;
  const result = evaluateCopilotVerdict([review({ id: 2, body }), review({ body: advisoryBody })], HEAD);
  assert.equal(result.state, "failure");
  assert.equal(result.advisoryId, undefined);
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

const repo = "example/game";

function mockFollowUps(t) {
  const pull = { number: 4, state: "open", head: { sha: HEAD }, updated_at: new Date().toISOString() };
  const reviews = [review({ id: 123, body: advisoryBody.replace("renderer", "@someone") })];
  const statuses = [];
  const issues = [];
  const github = { pull, reviews, statuses, issues, outage: true };
  t.mock.method(globalThis, "fetch", async (url, { method = "GET", body }) => {
    const { pathname: path, searchParams } = new URL(url);
    if (path.endsWith("/pulls")) return Response.json(searchParams.get("state") === pull.state ? [pull] : []);
    const offset = (Number(searchParams.get("page") ?? 1) - 1) * 100;
    if (path.endsWith("/reviews")) return Response.json(reviews.slice(offset, offset + 100));
    if (path.endsWith("/statuses")) {
      const matching = statuses.filter((s) => path.endsWith(`/${s.sha}/statuses`));
      return Response.json(matching.slice(offset, offset + 100));
    }
    if (path.endsWith(`/statuses/${pull.head.sha}`)) {
      statuses.unshift({ ...JSON.parse(body), sha: pull.head.sha, creator: { login: "github-actions[bot]" } });
      return Response.json(statuses[0]);
    }
    if (path.endsWith("/issues") && method === "GET") {
      return Response.json(searchParams.get("state") === "all" ? issues : []);
    }
    if (path.endsWith("/issues") && method === "POST") {
      if (github.outage) return new Response(null, { status: 503 });
      issues.push({ ...JSON.parse(body), state: "closed", user: { login: "github-actions[bot]" } });
      return Response.json(issues.at(-1));
    }
    throw new Error(`Unexpected ${method} ${path}`);
  });
  return github;
}

test("issue outages do not block clean statuses, and retries respect closed follow-ups", async (t) => {
  const github = mockFollowUps(t);
  const { statuses, issues } = github;
  await syncVerdicts(repo);
  assert.equal(statuses[0].state, "success");
  assert.equal(issues.length, 0);
  github.outage = false;
  await syncVerdicts(repo);
  await syncVerdicts(repo);
  assert.equal(statuses.length, 1);
  assert.equal(issues.length, 1);
  assert.match(issues[0].body, /example\/game\/pull\/4#pullrequestreview-123\b/u);
  assert.doesNotMatch(issues[0].title + issues[0].body, /@someone/u);
});

for (const [change, update] of [
  ["dismissal", { state: "DISMISSED" }],
  ["a blocking edit", { body: advisoryBody.replace("No open issues", "1 open issue") }],
]) {
  test(`after ${change}, the gate fails but the accepted advisory is filed once`, async (t) => {
    const github = mockFollowUps(t);
    const { reviews, statuses, issues } = github;
    reviews.unshift(review({ id: 122, body: advisoryBody }));
    await syncVerdicts(repo);
    assert.equal(statuses[0].state, "success");
    assert.equal(issues.length, 0);

    Object.assign(reviews.at(-1), update);
    github.outage = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      await syncVerdicts(repo);
      assert.equal(statuses[0].state, "failure");
      assert.equal(issues.length, 1);
      assert.match(issues[0].body, /#pullrequestreview-123\b/u);
    }
  });
}

test("only accepted advisories survive replacement, a new head and merge during an outage", async (t) => {
  const github = mockFollowUps(t);
  const { pull, reviews, statuses, issues } = github;
  reviews.unshift(review({ id: 122, body: advisoryBody })); // Never accepted by this workflow.
  await syncVerdicts(repo);
  reviews.push(review({ id: 124, body: advisoryBody }));
  await syncVerdicts(repo);
  reviews.push(review({ id: 125, state: "CHANGES_REQUESTED" }));
  await syncVerdicts(repo);
  assert.equal(statuses[0].state, "failure");
  pull.head.sha = OLD;
  reviews.push(review({ id: 126, commit_id: OLD }));
  await syncVerdicts(repo);
  assert.equal(statuses[0].state, "success");
  assert.equal(issues.length, 0);

  pull.state = "closed";
  github.outage = false;
  const count = statuses.length;
  await syncVerdicts(repo);
  await syncVerdicts(repo);
  assert.equal(statuses.length, count);
  assert.deepEqual(issues.map((i) => i.body.match(/#pullrequestreview-(\d+)/u)[1]).sort(), ["123", "124"]);
  for (const issue of issues) assert.ok(issue.body.includes(HEAD));
});

test("a merged PR's advisory is not lost beyond the first page of reviews or statuses", async (t) => {
  const github = mockFollowUps(t);
  const { pull, reviews, statuses, issues } = github;
  reviews.unshift(...Array.from({ length: 100 }, (_, id) => review({ id, commit_id: OLD })));
  await syncVerdicts(repo);
  assert.equal(statuses[0].state, "success");
  pull.state = "closed";
  statuses.unshift(...Array.from({ length: 100 }, () => ({ sha: HEAD, context: "other" })));
  github.outage = false;
  await syncVerdicts(repo);
  assert.equal(issues.length, 1);
  assert.match(issues[0].body, /#pullrequestreview-123\b/u);
});
