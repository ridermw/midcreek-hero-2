// Decides whether Copilot gave a clean verdict on the exact PR head commit.
// Runs from the trusted default branch. It never executes pull request content.

export const COPILOT_LOGIN = "copilot-pull-request-reviewer[bot]";
const ACTIONS_LOGIN = "github-actions[bot]";
const OVERVIEW_MARKER = "<!-- ccr-overview-v2 -->";
const CLEAN_HEADING = /^###\s+(?:🟢\s+Approval recommended|(?:🟢\s+)?No (?:open|new) issues)$/u;
const ADVISORY_HEADING = /^###\s+🔵\s+(?:Needs|Requires) a closer look$/u;
const CLEAN_BADGE = /^\*\*(No (?:open|new) issues)\*\*(?:\s+🎉)?$/u;
const FINDINGS = /(?:<summary>\s*(?:<strong>\s*)?|^\s*\*\*)[1-9]\d*\s+(?:open|new)\s+issues?\b/imu;

function isCopilot(user) {
  return user?.login === COPILOT_LOGIN && user?.type === "Bot";
}

function reviewOutcome(review) {
  if (review.state === "APPROVED") return "clean";
  if (review.state !== "COMMENTED") return;
  const body = review.body ?? "";
  const [marker, heading, ...lines] = body
    .split(/\r?\n/u)
    .map((line) => line.trimEnd())
    .filter(Boolean);
  if (marker !== OVERVIEW_MARKER || FINDINGS.test(body)) return;
  if (CLEAN_HEADING.test(heading) || CLEAN_BADGE.test(heading)) return "clean";
  if (!ADVISORY_HEADING.test(heading)) return;
  // Only the top-level overview counts, never examples, quotes or issue details.
  for (const line of lines) {
    if (/^\s*(?:<|>|#|\x60{3}|~{3})/u.test(line)) break;
    const badge = CLEAN_BADGE.exec(line);
    if (badge) return badge[1];
  }
}

export function evaluateCopilotVerdict(reviews, headSha) {
  const current = reviews
    .filter((r) => isCopilot(r.user) && r.commit_id === headSha)
    .sort((a, b) => {
      const byTime = Date.parse(a.submitted_at ?? 0) - Date.parse(b.submitted_at ?? 0);
      return byTime !== 0 ? byTime : a.id - b.id;
    });

  const latest = current.at(-1);
  if (!latest) {
    return {
      state: "pending",
      description: "Waiting for a Copilot review of the latest commit.",
    };
  }
  const outcome = reviewOutcome(latest);
  if (outcome === "clean") {
    return { state: "success", description: "Copilot gave a clean verdict on the latest commit" };
  }
  if (outcome) {
    return {
      state: "success",
      description: `Copilot: ${outcome}; closer look is advisory`,
      advisoryId: latest.id,
    };
  }
  return {
    state: "failure",
    description: `No clean Copilot verdict on the latest commit (${latest.state})`,
  };
}

// PRs that share a head commit share one commit status. Pass only when every one passes.
export function combineVerdicts(verdicts) {
  const failed = verdicts.find((v) => v.state === "failure");
  if (failed) return failed;
  const waiting = verdicts.find((v) => v.state === "pending");
  if (waiting) return waiting;
  return verdicts[0];
}

export function needsUpdate(current, verdict) {
  return !current || current.state !== verdict.state || current.description !== verdict.description;
}

async function api(path, init = {}) {
  const response = await fetch(`${process.env.GITHUB_API_URL ?? "https://api.github.com"}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...init.headers,
    },
  });
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} failed: ${response.status} ${await response.text()}`);
  }
  return response.status === 204 ? null : response.json();
}

async function paginate(path) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const batch = await api(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

// Statuses are listed newest first. Stop at the first match from this workflow.
async function latestOwnStatus(repo, sha, context) {
  for (let page = 1; ; page += 1) {
    const batch = await api(`/repos/${repo}/commits/${sha}/statuses?per_page=100&page=${page}`);
    const match = batch.find((s) => s.context === context && s.creator?.login === ACTIONS_LOGIN);
    if (match || batch.length < 100) return match;
  }
}

async function fileAdvisories(repo, advisories) {
  if (!advisories.length) return;
  // A closed follow-up is a decision, not a reason to open another issue.
  const issues = await paginate(`/repos/${repo}/issues?state=all&creator=${encodeURIComponent(ACTIONS_LOGIN)}`);
  for (const { number, sha, reviewId } of advisories) {
    const marker = `<!-- copilot-verdict:review-${reviewId} -->`;
    if (issues.some((i) => !i.pull_request && i.user?.login === ACTIONS_LOGIN && i.body?.includes(marker))) continue;

    // Link to the review rather than copying arbitrary mentions or instructions.
    const url = `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${repo}/pull/${number}#pullrequestreview-${reviewId}`;
    try {
      await api(`/repos/${repo}/issues`, {
        method: "POST",
        body: JSON.stringify({
          title: `Copilot follow-up: review the advisory on PR #${number}`,
          body: `${marker}\n\n[Copilot's review of #${number}](${url}) flagged a point for human review on \`${sha}\` without reporting actionable issues. Track any follow-up here; this advisory does not block merging.`,
        }),
      });
    } catch (error) {
      console.warn(`Could not file follow-up for PR #${number}:`, error.message);
    }
  }
}

// Evaluates every open PR once and updates the status on each head commit.
// The workflow serializes runs, so each run reads current reviews and wins in order.
export async function syncVerdicts(repo) {
  const context = "copilot-verdict";
  const pulls = await paginate(`/repos/${repo}/pulls?state=open`);

  const bySha = new Map();
  const advisories = [];
  for (const pull of pulls) {
    const verdict = evaluateCopilotVerdict(await paginate(`/repos/${repo}/pulls/${pull.number}/reviews`), pull.head.sha);
    if (verdict.advisoryId) {
      advisories.push({ number: pull.number, sha: pull.head.sha, reviewId: verdict.advisoryId });
    }
    const prefixed = { ...verdict, description: `#${pull.number}: ${verdict.description}` };
    bySha.set(pull.head.sha, [...(bySha.get(pull.head.sha) ?? []), prefixed]);
  }

  for (const [sha, verdicts] of bySha) {
    const verdict = combineVerdicts(verdicts);
    // Compare only with this workflow's own latest status. Statuses from other creators do not count.
    const current = await latestOwnStatus(repo, sha, context);
    const description = verdict.description.slice(0, 140);
    if (!needsUpdate(current, { state: verdict.state, description })) {
      console.log(`${sha}: unchanged (${verdict.state})`);
      continue;
    }
    await api(`/repos/${repo}/statuses/${sha}`, {
      method: "POST",
      body: JSON.stringify({ state: verdict.state, context, description, target_url: process.env.RUN_URL }),
    });
    console.log(`${sha}: ${verdict.state}: ${description}`);
  }

  // Retry even if the status was already posted. Never guess on a failed issue lookup.
  try {
    await fileAdvisories(repo, advisories);
  } catch (error) {
    console.warn("Could not check existing Copilot follow-ups:", error.message);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  syncVerdicts(process.env.GITHUB_REPOSITORY).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
