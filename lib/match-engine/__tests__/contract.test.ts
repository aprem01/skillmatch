import { describe, it, expect } from "vitest";
import { DICTIONARY_VERSION, ENGINE_VERSION, TAGGER_VERSION } from "../version";

describe("match-engine contract", () => {
  it("has integer versions", () => {
    for (const v of [DICTIONARY_VERSION, ENGINE_VERSION, TAGGER_VERSION]) expect(Number.isInteger(v)).toBe(true);
  });
});
