#!/usr/bin/env node
"use strict";

// Fetches Google and Facebook reviews through Apify and stores one JSON file
// per review in src/reviews/. Run weekly by
// .github/workflows/fetch-reviews.yml.

const { createHash } = require("node:crypto");
const { mkdir, readdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { parseArgs } = require("node:util");
const site = require("../src/_data/site.json");

const reviewsDir = path.join(__dirname, "..", "src", "reviews");

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const sources = {
  google: {
    actor: "nwua9Gu5YrADL7ZDj",
    startUrl: () => {
      if (!site.google_place_id) {
        fail("src/_data/site.json is missing google_place_id");
      }
      return `https://www.google.com/maps/place/?q=place_id:${site.google_place_id}`;
    },
    input: {
      reviewsSort: "newest",
      language: "en",
      scrapeReviewsPersonalData: true,
    },
    rows: (items) => items.flatMap((item) => item.reviews || []),
    review: (row) => ({
      name: row.name || row.authorName,
      content: row.text || row.reviewText,
      date: row.publishedAtDate,
      rating: row.stars || row.rating,
      url: row.reviewUrl || row.authorUrl,
    }),
  },
  facebook: {
    actor: "dX3d80hsNMilEwjXG",
    startUrl: () => {
      const page = site.socials?.Facebook;
      if (typeof page !== "string" || page === "") {
        fail("src/_data/site.json is missing socials.Facebook");
      }
      return `${page.replace(/\/$/, "")}/reviews/`;
    },
    input: {},
    rows: (items) => items,
    review: (row) => ({
      name: row.user?.name,
      content: row.text,
      date: row.date,
      rating: row.isRecommended ? 5 : 1,
      url: row.url,
    }),
  },
};

const actorItems = async (source, name, token) => {
  const response = await fetch(
    `https://api.apify.com/v2/acts/${source.actor}/run-sync-get-dataset-items?maxTotalChargeUsd=5`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        startUrls: [{ url: source.startUrl() }],
        maxReviews: 9999,
        ...source.input,
      }),
      signal: AbortSignal.timeout(5 * 60 * 1000),
    },
  );
  if (!response.ok) {
    fail(`Apify actor ${source.actor} (${name}): HTTP ${response.status}`);
  }
  return response.json();
};

const isHttps = (url) =>
  URL.canParse(url) && new URL(url).protocol === "https:";

const toDate = (value) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? ""
    : parsed.toISOString().slice(0, 10);
};

const normalize = (text) => text.trim().toLowerCase().replace(/\s+/g, " ");
const reviewKey = (review) =>
  `${review.source}\n${normalize(review.name)}\n${normalize(review.content)}`;

const slugify = (text) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "reviewer";

const normalizeReview = (row, source) => ({
  name: typeof row.name === "string" ? row.name.trim() : "",
  content: typeof row.content === "string" ? row.content.trim() : "",
  date: toDate(row.date),
  rating: Number.isInteger(row.rating) ? row.rating : 0,
  url: row.url,
  source,
});

const isReview = (review) =>
  review.name !== "" &&
  review.content !== "" &&
  review.date !== "" &&
  review.rating >= 4 &&
  review.rating <= 5 &&
  isHttps(review.url);

const filenameFor = (review) => {
  const id = createHash("sha256").update(review.url).digest("hex").slice(0, 12);
  return `${review.date}-${slugify(review.name)}-${review.source}-${id}.json`;
};

const readStored = async () => {
  await mkdir(reviewsDir, { recursive: true });
  const byUrl = new Map();
  const byKey = new Map();
  const files = (await readdir(reviewsDir)).filter((name) =>
    name.endsWith(".json"),
  );

  for (const filename of files) {
    const raw = await readFile(path.join(reviewsDir, filename), "utf8");
    let review;
    try {
      review = JSON.parse(raw);
    } catch {
      continue;
    }
    const record = { filename, raw };
    if (typeof review.name !== "string") continue;

    const key = reviewKey(review);
    byKey.set(key, byKey.has(key) ? null : record);

    if (typeof review.url === "string" && review.url !== "") {
      // Contributor/profile URLs can be shared by several reviews, so only
      // index URLs that uniquely identify a stored review.
      byUrl.set(review.url, byUrl.has(review.url) ? null : record);
    }
  }

  return { byUrl, byKey };
};

const storeReview = async (review, { byUrl, byKey }) => {
  const key = reviewKey(review);
  const record = byKey.get(key) || byUrl.get(review.url) || null;
  const filename = record?.filename || filenameFor(review);
  const raw = `${JSON.stringify(review, null, 2)}\n`;

  if (record?.raw === raw) return false;

  await writeFile(path.join(reviewsDir, filename), raw);
  byKey.set(key, { filename, raw });
  byUrl.delete(review.url);
  return true;
};

const readOptions = () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { dataset: { type: "string" } },
  });
  const [requested] = positionals;
  if (
    positionals.length > 1 ||
    (requested && !Object.hasOwn(sources, requested)) ||
    (values.dataset && !requested)
  ) {
    return fail(
      "Usage: node scripts/fetch-reviews.js [google|facebook] [--dataset file.json]",
    );
  }
  return { requested, dataset: values.dataset };
};

const importSource = async (name, options, token, stored) => {
  const source = sources[name];
  const items = options.dataset
    ? await readFile(options.dataset, "utf8").then(JSON.parse)
    : await actorItems(source, name, token);

  if (!Array.isArray(items)) {
    fail(`${name}: expected an Apify dataset array`);
  }

  const reviews = source.rows(items).map((row) => {
    return normalizeReview(source.review(row), name);
  });
  const valid = reviews.filter(isReview);
  let saved = 0;

  for (const review of valid) {
    if (await storeReview(review, stored)) saved++;
  }

  console.log(`${name}: stored or updated ${saved} of ${valid.length} reviews`);
};

const main = async () => {
  const options = readOptions();
  const token = process.env.APIFY_API_TOKEN;
  if (!options.dataset && !token) {
    fail("Set APIFY_API_TOKEN to fetch reviews");
  }

  const stored = await readStored();
  const selected = options.requested
    ? [options.requested]
    : Object.keys(sources);

  for (const name of selected) {
    await importSource(name, options, token, stored);
  }
};

main().catch((error) => fail(error.stack || error.message));
