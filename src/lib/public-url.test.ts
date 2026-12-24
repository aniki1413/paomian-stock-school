import assert from "node:assert/strict";
import test from "node:test";
import { publicUrl, routerBasepath } from "./public-url.ts";

test("keeps root-relative assets when the default base is /", () => {
  assert.equal(publicUrl("/family.jpg"), "/family.jpg");
  assert.equal(publicUrl("/characters/dad.png"), "/characters/dad.png");
  assert.equal(publicUrl("web-privacy.html"), "/web-privacy.html");
});

test("leaves absolute and special URLs unchanged", () => {
  assert.equal(publicUrl("https://fonts.googleapis.com/css2?family=Noto+Sans+TC"), "https://fonts.googleapis.com/css2?family=Noto+Sans+TC");
  assert.equal(publicUrl("data:image/png;base64,abc"), "data:image/png;base64,abc");
});

test("derives the router basepath from Vite BASE_URL", () => {
  assert.equal(routerBasepath("/"), "/");
  assert.equal(routerBasepath("/paomian-stock-school/"), "/paomian-stock-school");
  assert.equal(routerBasepath("/paomian-stock-school"), "/paomian-stock-school");
});
