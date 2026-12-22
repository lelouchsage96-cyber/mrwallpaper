import assert from "node:assert/strict";
import { test } from "node:test";
import { mayOpenMockups, mockupContentType, mockupFilePath, withMockupBase } from "./mockup-access.ts";

test("only admins and switched-on moderators may open the mockup page", () => {
  const row = (role: string, status = "active", granted = false) => ({ role, status, granted });
  assert.equal(mayOpenMockups(row("admin")), true);
  assert.equal(mayOpenMockups(row("moderator")), false);
  assert.equal(mayOpenMockups(row("moderator", "active", true)), true);
  assert.equal(mayOpenMockups(row("user", "active", true)), false);
  assert.equal(mayOpenMockups(row("creator", "active", true)), false);
  assert.equal(mayOpenMockups(row("admin", "suspended")), false);
  assert.equal(mayOpenMockups(row("moderator", "suspended", true)), false);
  assert.equal(mayOpenMockups(undefined), false);
});

test("file paths stay inside the mockup folder", () => {
  assert.equal(mockupFilePath(undefined), "index.html");
  assert.equal(mockupFilePath("/"), "index.html");
  assert.equal(mockupFilePath("assets/index-Ab_1.js"), "assets/index-Ab_1.js");
  for (const bad of ["../secret", "assets/../../x", "a//b", ".env", "a/.git", "a\\b", "a?b", "x".repeat(201)]) {
    assert.equal(mockupFilePath(bad), null, bad);
  }
});

test("page base and content types", () => {
  assert.equal(withMockupBase("<html><head><title>x</title></head></html>"), '<html><head><base href="/mockups/"><title>x</title></head></html>');
  assert.equal(withMockupBase("<header></header>"), "<header></header>");
  assert.equal(mockupContentType("a/b.WOFF2"), "font/woff2");
  assert.equal(mockupContentType("blob"), "application/octet-stream");
});
