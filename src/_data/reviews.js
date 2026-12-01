const { readdirSync, readFileSync } = require("node:fs");
const path = require("node:path");

const reviewsDir = path.join(__dirname, "..", "reviews");

// Higher wins when the same review appears on more than one platform.
const sourcePriority = { google: 2, facebook: 1 };

const normalize = (text) =>
  (text || "").toLowerCase().replace(/\s+/g, " ").trim();

const dedupeKey = (review) =>
  `${normalize(review.name)}|${normalize(review.content).slice(0, 200)}`;

const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase()
    .slice(0, 2);

const isReview = (review) =>
  review &&
  typeof review.name === "string" &&
  review.name.trim() !== "" &&
  typeof review.content === "string" &&
  review.content.trim() !== "" &&
  typeof review.date === "string" &&
  review.date !== "" &&
  Number.isInteger(review.rating) &&
  review.rating >= 1 &&
  review.rating <= 5 &&
  typeof review.url === "string";

let files = [];
try {
  files = readdirSync(reviewsDir).filter((name) => name.endsWith(".json"));
} catch {
  // No reviews have been imported yet.
}

const best = new Map();
for (const filename of files) {
  let review;
  try {
    review = JSON.parse(readFileSync(path.join(reviewsDir, filename), "utf8"));
  } catch {
    continue;
  }
  if (!isReview(review)) continue;

  const key = dedupeKey(review);
  const current = best.get(key);
  const priority = sourcePriority[review.source] ?? 0;
  const currentPriority = current ? (sourcePriority[current.source] ?? 0) : -1;
  if (!current || priority > currentPriority) {
    best.set(key, review);
  }
}

module.exports = Array.from(best.values())
  .map((review) => ({ ...review, initials: initials(review.name) }))
  .sort((a, b) => b.date.localeCompare(a.date));
