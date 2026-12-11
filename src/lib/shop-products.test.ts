import assert from "node:assert/strict";
import { test } from "node:test";
import { matchShopProducts, SHOP_PRODUCTS, shopProductUrl } from "./shop-products.ts";

const slugs = (items: { slug: string }[]) => items.map((item) => item.slug);

test("a koi wallpaper gets the koi case first", () => {
  const out = matchShopProducts({ title: "Red Koi Pond", tags: ["koi fish", "japanese"], categoryName: "Nature" });
  assert.equal(out[0]?.slug, "red-koi-snap-iphone-case");
});

test("plurals in tags still match", () => {
  const out = matchShopProducts({ title: "Sleepy kittens", tags: ["cats", "cute"] });
  assert.ok(slugs(out).includes("halftone-cat-magsafe-iphone-case"));
});

test("a colour alone never matches a case", () => {
  assert.deepEqual(matchShopProducts({ title: "Red and black gradient", tags: ["red", "black", "dark"] }), []);
});

test("returns at most the limit, best score first", () => {
  const out = matchShopProducts({ title: "Japanese dragon", tags: ["dragon", "japan", "red"] }, 2);
  assert.equal(out.length, 2);
  assert.ok(out.every((item) => item.themes.some((theme) => ["dragon", "japan", "japanese"].includes(theme))));
});

test("every case has a unique slug and a shop URL", () => {
  assert.equal(new Set(slugs(SHOP_PRODUCTS)).size, SHOP_PRODUCTS.length);
  assert.match(shopProductUrl(SHOP_PRODUCTS[0]!), /^https:\/\/mrwallpaper-shop\.fourthwall\.com\/products\/[a-z0-9-]+$/);
});
