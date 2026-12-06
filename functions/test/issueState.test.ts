// `applyIssue` et un état d'Issue plus ancien que l'état stocké (`github_updated_at`) : un
// événement du webhook rejoué ou livré en retard, ou une liste lue par la passe horaire avant
// une écriture plus récente, ne change plus le statut. Firestore en mémoire
// (`fakeFirestore.ts`), GitHub par un `fetch` simulé.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

import { Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";

import * as firestoreModule from "../src/firestore";
import { allowedDecisions } from "../src/tickets/decisionModel";
import { githubClient, type FetchLike } from "../src/tickets/github";
import { applyIssue } from "../src/tickets/issueState";
import { isOlderIssueSnapshot, type IssueView } from "../src/tickets/model";
import { FakeDb } from "./fakeFirestore";

const OWNER = 16348852;
const TOKEN = "github_pat_11AAAAAAAAAAAAAAAAAAAA_secretsecretsecretsecret";
const BEFORE = "2026-11-12T08:59:59Z";
const STORED = "2026-11-12T09:00:00Z";
const AFTER = "2026-11-12T09:00:01Z";
const CHECKED = Timestamp.fromMillis(Date.parse("2026-11-12T09:00:05Z"));

let db: FakeDb;
let calls: string[];

beforeEach(() => {
  db = new FakeDb();
  calls = [];
  mock.method(firestoreModule, "firestore", async () => db.kit());
});

afterEach(() => mock.restoreAll());

const ticket = () => db.read("tickets/t-1") ?? {};

function seedTicket(extra: Record<string, unknown>): void {
  db.seed("tickets/t-1", {
    github_issue_number: 12,
    github_updated_at: STORED,
    github_checked_at: CHECKED,
    allowed_decisions: [],
    ...extra,
  });
}

/** GitHub simulé : seuls les commentaires de l'Issue n° 12 se lisent. */
function fakeFetch(comments: unknown[]): FetchLike {
  return async (url, init) => {
    const path = new URL(url).pathname;
    calls.push(`${String(init.method)} ${path}`);
    const ok = path.endsWith("/issues/12/comments");
    return new Response(JSON.stringify(ok ? comments : { message: "inattendu" }), {
      status: ok ? 200 : 500,
      headers: { "content-type": "application/json" },
    });
  };
}

function issue(extra: Partial<IssueView>): IssueView {
  return {
    number: 12,
    state: "open",
    stateReason: null,
    labels: ["source:app"],
    isPullRequest: false,
    updatedAt: STORED,
    comments: 0,
    ...extra,
  };
}

async function snapshot(): Promise<DocumentSnapshot> {
  return (await db.collection("tickets").doc("t-1").get()) as unknown as DocumentSnapshot;
}

async function run(
  view: IssueView,
  opts: { forceComments?: boolean; comments?: unknown[]; snap?: DocumentSnapshot } = {},
): Promise<void> {
  const client = githubClient(TOKEN, fakeFetch(opts.comments ?? []));
  await applyIssue(client, opts.snap ?? (await snapshot()), view, {
    forceComments: opts.forceComments,
  });
}

describe("isOlderIssueSnapshot", () => {
  it("strictement antérieur seul ; même date, date absente ou illisible : faux", () => {
    assert.equal(isOlderIssueSnapshot(BEFORE, STORED), true);
    assert.equal(isOlderIssueSnapshot(STORED, STORED), false);
    assert.equal(isOlderIssueSnapshot(AFTER, STORED), false);
    assert.equal(isOlderIssueSnapshot("2026-11-12T10:00:00+01:00", STORED), false);
    assert.equal(isOlderIssueSnapshot("2026-11-12T09:59:59+01:00", STORED), true);
    assert.equal(isOlderIssueSnapshot(null, STORED), false);
    assert.equal(isOlderIssueSnapshot(BEFORE, undefined), false);
    assert.equal(isOlderIssueSnapshot(BEFORE, 12), false);
    assert.equal(isOlderIssueSnapshot("hier", STORED), false);
    assert.equal(isOlderIssueSnapshot(BEFORE, "hier"), false);
  });

  it("une date stockée dans le futur ne fige pas le statut", () => {
    const now = Date.parse("2026-12-06T12:00:00Z");
    assert.equal(isOlderIssueSnapshot("2026-12-06T11:00:00Z", "2099-01-01T00:00:00Z", now), false);
    assert.equal(isOlderIssueSnapshot("2026-12-06T11:00:00Z", "2026-12-06T12:05:01Z", now), false);
    assert.equal(isOlderIssueSnapshot("2026-12-06T11:00:00Z", "2026-12-06T12:05:00Z", now), true);
  });
});

describe("applyIssue : état d'Issue plus ancien que l'état stocké", () => {
  for (const status of ["refused", "closed"] as const) {
    it(`ticket ${status}, ancien état ouvert rejoué : ticket inchangé`, async () => {
      seedTicket({ status });
      const before = ticket();
      await run(issue({ updatedAt: BEFORE, labels: ["source:app", "statut:analysé"] }));
      const t = ticket();
      assert.equal(t.status, status);
      assert.deepEqual(t.allowed_decisions, []);
      assert.equal(t.github_updated_at, STORED);
      assert.equal(t.github_checked_at, before.github_checked_at);
      assert.equal(t.status_changed_at, undefined);
    });
  }

  it("ticket livré, ancien état ouvert rejoué : statut et PR de livraison gardés", async () => {
    seedTicket({
      status: "delivered",
      delivered_pr_number: 34,
      delivered_pr_url: "https://github.com/ChinaFred/KassBeer/pull/34",
      delivered_version: "0.2.30",
      delivered_checked_at: CHECKED,
    });
    await run(issue({ updatedAt: BEFORE, labels: ["source:app", "validé", "statut:en-cours"] }));
    const t = ticket();
    assert.equal(t.status, "delivered");
    assert.equal(t.delivered_pr_number, 34);
    assert.equal(t.delivered_pr_url, "https://github.com/ChinaFred/KassBeer/pull/34");
    assert.equal(t.delivered_version, "0.2.30");
    assert.equal(t.delivered_checked_at, CHECKED);
    assert.equal(t.github_updated_at, STORED);
  });

  it("ticket En cours, ancien état fermé rejoué : ticket inchangé", async () => {
    seedTicket({
      status: "in_progress",
      allowed_decisions: allowedDecisions("in_progress", false),
    });
    await run(issue({ updatedAt: BEFORE, state: "closed", stateReason: "not_planned" }));
    const t = ticket();
    assert.equal(t.status, "in_progress");
    assert.equal(t.github_updated_at, STORED);
  });

  it("date stockée en 2099 : l'état réel s'applique et remplace la date", async () => {
    seedTicket({ status: "closed", github_updated_at: "2099-01-01T00:00:00Z" });
    await run(issue({ updatedAt: AFTER, labels: ["source:app", "statut:analysé"] }));
    const t = ticket();
    assert.equal(t.status, "analyzed");
    assert.equal(t.github_updated_at, AFTER);
    assert.notEqual(t.github_checked_at, CHECKED);
  });

  it("même date : appliqué (GitHub date à la seconde)", async () => {
    seedTicket({ status: "closed" });
    await run(issue({ updatedAt: STORED, labels: ["source:app", "statut:analysé"] }));
    const t = ticket();
    assert.equal(t.status, "analyzed");
    assert.deepEqual(t.allowed_decisions, allowedDecisions("analyzed"));
    assert.equal(t.github_updated_at, STORED);
  });

  it("ordre normal, Issue rouverte après la clôture : appliqué, PR de livraison effacée", async () => {
    seedTicket({
      status: "delivered",
      delivered_pr_number: 34,
      delivered_pr_url: "https://github.com/ChinaFred/KassBeer/pull/34",
      delivered_version: "0.2.30",
      delivered_checked_at: CHECKED,
    });
    await run(issue({ updatedAt: AFTER }));
    const t = ticket();
    assert.equal(t.status, "received");
    assert.equal(t.delivered_pr_number, undefined);
    assert.equal(t.delivered_checked_at, undefined);
    assert.equal(t.github_updated_at, AFTER);
    assert.notEqual(t.github_checked_at, CHECKED);
  });

  it("ordre normal, Issue fermée après l'état stocké : appliqué", async () => {
    seedTicket({ status: "analyzed", allowed_decisions: allowedDecisions("analyzed") });
    await run(issue({ updatedAt: AFTER, state: "closed", stateReason: "not_planned" }));
    const t = ticket();
    assert.equal(t.status, "refused");
    assert.equal(t.github_updated_at, AFTER);
  });

  it("ticket sans github_updated_at : appliqué", async () => {
    db.seed("tickets/t-1", { github_issue_number: 12, status: "received" });
    await run(issue({ updatedAt: BEFORE, labels: ["source:app", "statut:analysé"] }));
    assert.equal(ticket().status, "analyzed");
    assert.equal(ticket().github_updated_at, BEFORE);
  });

  it("état plus récent écrit entre la lecture et la transaction (liste de la passe horaire) : ticket inchangé", async () => {
    // Le ticket lu par la passe : ouvert, à la date de la liste.
    seedTicket({ status: "analyzed", github_updated_at: BEFORE });
    const snap = await snapshot();
    // Entre-temps, le webhook a appliqué la fermeture.
    seedTicket({ status: "refused", github_updated_at: AFTER });
    await run(issue({ updatedAt: STORED, labels: ["source:app", "validé"] }), { snap });
    const t = ticket();
    assert.equal(t.status, "refused");
    assert.deepEqual(t.allowed_decisions, []);
    assert.equal(t.github_updated_at, AFTER);
    assert.equal(t.github_checked_at, CHECKED);
  });

  it("événement périmé d'un commentaire du compte 16348852 : commentaires relus sur GitHub, statut gardé", async () => {
    seedTicket({ status: "refused" });
    const comments = [
      {
        id: 7,
        user: { id: OWNER },
        body: "## Analyse\n\nTexte de l'analyse.",
        created_at: "2026-11-12T08:59:00Z",
        updated_at: "2026-11-12T08:59:00Z",
      },
      {
        id: 8,
        user: { id: OWNER },
        body: "Réponse : hors du périmètre.",
        created_at: "2026-11-12T08:59:30Z",
        updated_at: "2026-11-12T08:59:30Z",
      },
    ];
    await run(issue({ updatedAt: BEFORE, comments: 2, labels: ["source:app", "validé"] }), {
      forceComments: true,
      comments,
    });
    assert.deepEqual(calls, ["GET /repos/ChinaFred/KassBeer/issues/12/comments"]);
    const t = ticket();
    assert.equal(t.status, "refused");
    assert.equal(t.github_updated_at, STORED);
    assert.equal(t.reply_text, "hors du périmètre.");
    const analysis = db.read("tickets/t-1/admin/analysis");
    assert.ok(analysis !== undefined, "analyses écrites");
    assert.match(JSON.stringify(analysis), /Texte de l'analyse/);
  });
});
