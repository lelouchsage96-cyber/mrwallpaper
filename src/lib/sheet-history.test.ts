import assert from "node:assert/strict";
import { test } from "node:test";
import { closeSheet, openSheet, sheetNow, staysHere, watchSheets } from "./sheet-history.ts";

test("only a step on the same page is kept from the router", () => {
  assert.equal(staysHere({ __TSR_key: "a" }, "a"), true); // back from the sheet
  assert.equal(staysHere({ __TSR_key: "a", mwSheet: "x" }, "a"), true); // forward to it again
  assert.equal(staysHere({ __TSR_key: "a", mwSheet: "x" }, "b"), false); // back from another page
  assert.equal(staysHere(null, "a"), false);
  assert.equal(staysHere({}, undefined), false);
});

test("a sheet opens and closes without the router hearing of it, and a real step back still reaches it", () => {
  class FakeHistory {
    entries: unknown[] = [{ __TSR_key: "before" }, { __TSR_key: "gallery", __TSR_index: 1 }];
    at = 1;
    get state() {
      return this.entries[this.at];
    }
    pushState(state: unknown) {
      this.entries = [...this.entries.slice(0, this.at + 1), state];
      this.at += 1;
    }
    back() {
      this.at -= 1;
      const event = Object.assign(new Event("popstate"), { state: this.state });
      target.dispatchEvent(event);
    }
  }
  const target = new EventTarget();
  const history = new FakeHistory();
  let pushesSeen = 0;
  // The router wraps the object's own pushState, as it does in the browser.
  Object.defineProperty(history, "pushState", { value: () => void (pushesSeen += 1) });
  const window = Object.assign(target, { history });
  Object.assign(globalThis, { window, History: FakeHistory });

  const heard: unknown[] = [];
  watchSheets(() => "gallery");
  target.addEventListener("popstate", (event) => heard.push((event as Event & { state: unknown }).state));

  openSheet("design");
  assert.equal(sheetNow(), "design");
  assert.equal(pushesSeen, 0);
  assert.deepEqual(history.state, { __TSR_key: "gallery", __TSR_index: 1, mwSheet: "design" });

  closeSheet();
  assert.equal(sheetNow(), undefined);
  assert.deepEqual(heard, []);
  closeSheet(); // nothing is open, so nothing moves
  assert.equal(history.at, 1);

  history.back();
  assert.deepEqual(heard, [{ __TSR_key: "before" }]);
});
