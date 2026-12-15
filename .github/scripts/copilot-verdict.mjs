// Decides whether Copilot gave a positive verdict on the exact PR head commit.
// Runs from the trusted default branch. It never executes pull request content.

export const COPILOT_LOGIN = "copilot-pull-request-reviewer[bot]";
const OVERVIEW_MARKER = "<!-- ccr-overview-v2 -->";
const POSITIVE_HEADING = /^###\s+🟢\s+Approval recommended\s*$/u;

function isCopilot(user) {
  return user?.login === COPILOT_LOGIN && user?.type === "Bot";
}

function isPositive(review) {
  if (review.state === "APPROVED") return true;
  if (review.state !== "COMMENTED") return false;
  // The verdict is the first nonblank line after the overview marker. Later text can quote anything.
  const body = review.body ?? "";
  const start = body.indexOf(OVERVIEW_MARKER);
  if (start === -1) return false;
  const firstLine = body
    .slice(start + OVERVIEW_MARKER.length)
    .split(/\r?\n/u)
    .find((line) => line.trim() !== "");
  return POSITIVE_HEADING.test(firstLine?.trim() ?? "");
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
      description: "Waiting for a Copilot review of the latest commit. The check updates every 5 minutes.",
    };
  }
  if (isPositive(latest)) {
    return { state: "success", description: "Copilot gave a positive verdict on the latest commit" };
  }
  return {
    state: "failure",
    description: `Copilot verdict on the latest commit is not positive (${latest.state})`,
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
    const match = batch.find((s) => s.context === context && s.creator?.login === "github-actions[bot]");
    if (match || batch.length < 100) return match;
  }
}

// Evaluates every open PR once and updates the status on each head commit.
// The workflow serializes runs, so each run reads current reviews and wins in order.
async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const context = "copilot-verdict";
  const pulls = await paginate(`/repos/${repo}/pulls?state=open`);

  const bySha = new Map();
  for (const pull of pulls) {
    const verdict = evaluateCopilotVerdict(await paginate(`/repos/${repo}/pulls/${pull.number}/reviews`), pull.head.sha);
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
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
