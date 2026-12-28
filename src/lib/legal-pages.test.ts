import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { communityGuidelines } from "./legal-guidelines.ts";
import { privacyPolicy } from "./legal-privacy.ts";
import { copyrightPolicy, termsOfService } from "./legal-terms.ts";

const pages = { privacyPolicy, termsOfService, copyrightPolicy, communityGuidelines };

test("every policy page has a description, a date and unique sections", () => {
  for (const [name, page] of Object.entries(pages)) {
    assert.ok(page.description.length > 40 && page.description.length <= 160, `${name} description length`);
    assert.match(page.updated, /^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
    const titles = page.sections.map((section) => section.title);
    assert.equal(new Set(titles).size, titles.length, `${name} repeats a section title`);
    for (const section of page.sections) assert.ok(section.body?.length || section.points?.length, `${name}: ${section.title} is empty`);
  }
});

test("links in the policy pages point to pages that exist", () => {
  const routes = new URL("../routes/", import.meta.url);
  const text = JSON.stringify(pages);
  const legal = readFileSync(new URL("./legal-pages.ts", import.meta.url), "utf8");
  for (const [, href] of text.matchAll(/\]\((\/[^)]*)\)/g)) {
    const legalKey = /^\/legal\/(.+)$/.exec(href)?.[1];
    if (legalKey) assert.match(legal, new RegExp(`\\n  ${legalKey}: \\{`), `${href} is missing`);
    else assert.ok(existsSync(new URL(`.${href}.tsx`, routes)), `${href} is missing`);
  }
});
