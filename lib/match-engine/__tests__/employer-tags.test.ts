import { describe, it, expect } from "vitest";
import { jobTagsFromEmployerSkills } from "../employer-tags";

describe("jobTagsFromEmployerSkills", () => {
  it("keeps the employer's required/optional split and wording, and reports what it can't name", () => {
    const r = jobTagsFromEmployerSkills(
      ["Light housekeeping and laundry", "Client dignity and privacy"],
      ["Laundry", "Dementia care"],
    );
    expect(r.tags).toEqual([
      { skillId: "light-housekeeping", importance: "required", evidence: "Light housekeeping and laundry" },
      { skillId: "laundry", importance: "required", evidence: "Light housekeeping and laundry" },
      { skillId: "dementia-care", importance: "preferred", evidence: "Dementia care" },
    ]);
    expect(r.unmapped).toEqual(["Client dignity and privacy"]);
  });
});
