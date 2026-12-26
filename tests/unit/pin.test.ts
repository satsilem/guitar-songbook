import assert from "node:assert/strict";
import { test } from "node:test";
import { pinProblem } from "../../src/lib/password.ts";

test("a PIN is six digits and not one people try first", () => {
  for (const pin of ["480317", "095162", "731905"]) assert.equal(pinProblem(pin), null, pin);
  for (const pin of ["", "1234", "48031", "4803177", "48031a", "٤٨٠٣١٧", " 480317"]) {
    assert.match(pinProblem(pin)!, /6 digits/, pin);
  }
  for (const pin of ["000000", "123456", "654321", "890123", "121212", "123123", "112233", "159753"]) {
    assert.match(pinProblem(pin)!, /guess/, pin);
  }
});
