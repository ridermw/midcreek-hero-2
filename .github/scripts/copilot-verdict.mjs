// Decides whether Copilot gave a clean verdict on the exact PR head commit.
// Runs from the trusted default branch. It never executes pull request content.

export const COPILOT_LOGIN = "copilot-pull-request-reviewer[bot]";
const ACTIONS_LOGIN = "github-actions[bot]";
const OVERVIEW_MARKER = "<!-- ccr-overview-v2 -->";
const CLEAN_HEADING = /^###\s+(?:🟢\s+Approval recommended|(?:🟢\s+)?No (?:open|new) issues)$/u;
const ADVISORY_HEADING = /^###\s+🔵\s+(?:Needs|Requires) a closer look$/u;
const CLEAN_BADGE = /^\*\*(No (?:open|new) issues)\*\*(?:\s+🎉)?$/u;
const FINDINGS = /^ {0,3}(?:(?:<details\b[^>]*>\s*)?<summary>\s*(?:<strong>\s*)?|\*\*)[1-9]\d*\s+(?:open|new)\s+issues?\b/imu;

function isCopilot(user) {
  return user?.login === COPILOT_LOGIN && user?.type === "Bot";
}

function hasFindings(lines) {
  let fence;
  const outside = lines.filter((line) => {
    const delimiter = /^ {0,3}(\x60{3,}|~{3,})(.*)$/u.exec(line);
    if (!delimiter) return !fence;
    const [, marker, info] = delimiter;
    if (marker[0] === "`" && info.includes("`")) return !fence;
    if (!fence) fence = marker;
    else if (!info && marker.startsWith(fence)) fence = undefined;
    // Keep delimiters so a multiline summary cannot span an example.
    return true;
  });
  return FINDINGS.test(outside.join("\n"));
}

function reviewOutcome(review) {
  if (review.state === "APPROVED") return "clean";
  if (review.state !== "COMMENTED") return;
  const body = review.body ?? "";
  const [marker, heading, ...lines] = body
    .split(/\r?\n/u)
    .map((line) => line.trimEnd())
    .filter(Boolean);
  if (marker !== OVERVIEW_MARKER || hasFindings(lines)) return;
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

const CONTEXT = "copilot-verdict";
const RECEIPT = "#copilot-advisories=";

function ownStatus(status) {
  return status.context === CONTEXT && status.creator?.login === ACTIONS_LOGIN;
}

// Statuses are listed newest first. Stop at the first match from this workflow.
async function latestOwnStatus(repo, sha) {
  for (let page = 1; ; page += 1) {
    const batch = await api(`/repos/${repo}/commits/${sha}/statuses?per_page=100&page=${page}`);
    const match = batch.find(ownStatus);
    if (match || batch.length < 100) return match;
  }
}

function validAdvisory(number, sha, reviewId) {
  return Number.isSafeInteger(number) && number > 0 && Number.isSafeInteger(reviewId) && reviewId > 0
    && typeof sha === "string" && /^[0-9a-f]{40}$/iu.test(sha);
}

async function advisoryHistory(path) {
  try {
    return await paginate(path);
  } catch (error) {
    console.warn("Could not read Copilot advisory history:", error.message);
    return [];
  }
}

async function recoverAdvisories(repo, history, advisories) {
  // Only revisit recently active closed PRs, never scan the repository's entire history.
  const cutoff = Date.now() - 7 * 86_400_000;
  for (let page = 1; ; page++) {
    const closed = await api(`/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`);
    for (const { number, updated_at } of closed) {
      if (Date.parse(updated_at) < cutoff) break;
      history.set(number, await advisoryHistory(`/repos/${repo}/pulls/${number}/reviews`));
    }
    if (closed.length < 100 || Date.parse(closed.at(-1).updated_at) < cutoff) break;
  }

  const candidates = [];
  for (const [number, reviews] of history) {
    for (const review of reviews) {
      const { id, commit_id: sha } = review;
      if (advisories.has(id) || !validAdvisory(number, sha, id) || !isCopilot(review.user)) continue;
      // A review may have been edited or dismissed since its advisory was accepted.
      candidates.push({ number, sha, reviewId: id });
    }
  }

  // An old overview alone is not evidence that it ever passed this policy.
  const receipts = new Map();
  for (const candidate of candidates) {
    const { sha, reviewId } = candidate;
    if (!receipts.has(sha)) {
      const statuses = await advisoryHistory(`/repos/${repo}/commits/${sha}/statuses`);
      const ids = statuses.filter(ownStatus).flatMap((s) => s.target_url?.split(RECEIPT)[1]?.split(",") ?? []);
      receipts.set(sha, new Set(ids));
    }
    if (receipts.get(sha).has(String(reviewId))) advisories.set(reviewId, candidate);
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
  const pulls = await paginate(`/repos/${repo}/pulls?state=open`);

  const bySha = new Map();
  const advisories = new Map();
  const history = new Map();
  for (const pull of pulls) {
    const reviews = await paginate(`/repos/${repo}/pulls/${pull.number}/reviews`);
    history.set(pull.number, reviews);
    const verdict = evaluateCopilotVerdict(reviews, pull.head.sha);
    if (validAdvisory(pull.number, pull.head.sha, verdict.advisoryId)) {
      advisories.set(verdict.advisoryId, { number: pull.number, sha: pull.head.sha, reviewId: verdict.advisoryId });
    }
    const prefixed = { ...verdict, description: `#${pull.number}: ${verdict.description}` };
    bySha.set(pull.head.sha, [...(bySha.get(pull.head.sha) ?? []), prefixed]);
  }

  for (const [sha, verdicts] of bySha) {
    const verdict = combineVerdicts(verdicts);
    // Compare only with this workflow's own latest status. Statuses from other creators do not count.
    const current = await latestOwnStatus(repo, sha);
    const description = verdict.description.slice(0, 140);
    // Record every accepted advisory on this head without changing the shared verdict or its description.
    const ids = verdicts.map((v) => v.advisoryId).filter((id) => advisories.has(id)).join(",");
    const receipt = ids && RECEIPT + ids;
    const missingReceipt = receipt && !current?.target_url?.endsWith(receipt);
    if (!missingReceipt && !needsUpdate(current, { state: verdict.state, description })) {
      console.log(`${sha}: unchanged (${verdict.state})`);
      continue;
    }
    const runUrl = process.env.RUN_URL ?? `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${repo}/actions`;
    const target_url = receipt ? runUrl + receipt : process.env.RUN_URL;
    await api(`/repos/${repo}/statuses/${sha}`, {
      method: "POST",
      body: JSON.stringify({ state: verdict.state, context: CONTEXT, description, target_url }),
    });
    console.log(`${sha}: ${verdict.state}: ${description}`);
  }

  try {
    await recoverAdvisories(repo, history, advisories);
  } catch (error) {
    console.warn("Could not reconcile prior Copilot advisories:", error.message);
  }
  // Retry even if the status was already posted. Never guess on a failed issue lookup.
  try {
    await fileAdvisories(repo, [...advisories.values()]);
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
