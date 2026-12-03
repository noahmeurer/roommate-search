import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DashboardContents } from "../src/components/dashboard";
import type { Card, ReviewState } from "../src/lib/types";

const card: Card = {
  id: "1",
  display_name: "Ada",
  age: 28,
  work_or_studies: "Design",
  summary: "Quiet and tidy.",
  show_female_tag: true,
  received_at: "2026-12-01T12:00:00Z",
  source: "flatfox",
  messages: [{ id: "m", received_at: "2026-12-01T12:00:00Z", body_text: "Hello", has_attachment: false }],
  last_event_id: null,
  state: "undecided",
  superliked: false,
  likes: 1,
  dislikes: 0,
  named_votes: [{ name: "Noah", state: "liked", superliked: true }, { name: "Bea", state: "disliked", superliked: false }],
};

function markup(namedVotes: Card["named_votes"], superlikes = 0) {
  const state: ReviewState = {
    cards: [{ ...card, superlikes, named_votes: namedVotes }],
    superlikes_remaining: 3,
    undo_event_id: null,
    volume: [],
    coverage: { total: 1, others_reviewed: 1, you_reviewed: 0 },
  };
  return renderToStaticMarkup(createElement(DashboardContents, { state }));
}

test("an expanded ranking row shows roommate decisions before the full card", () => {
  const html = markup(card.named_votes);
  const rank = html.slice(html.indexOf('class="rank-card"'));
  const decisions = rank.indexOf("Roommate Decisions");
  const fullCard = rank.indexOf('class="application-card');
  assert.ok(decisions !== -1 && fullCard !== -1 && decisions < fullCard);
});

test("a ranking row without roommate decisions still shows the full card", () => {
  const html = markup(null);
  const rank = html.slice(html.indexOf('class="rank-card"'));
  assert.equal(rank.includes("Roommate Decisions"), false);
  assert.ok(rank.includes('class="application-card'));
});

test("only multiple Superlikes add a number to the dashboard star", () => {
  assert.doesNotMatch(markup(null), /class="star-badge"/);
  const one = markup(card.named_votes, 1);
  assert.match(one, /aria-label="1 Superlike"/);
  assert.match(one, / Superliked/);
  assert.doesNotMatch(one, /<sup>/);
  assert.match(markup(null, 2), /<sup>2<\/sup>/);
});
