import { describe, expect, it } from "vitest";
import { validateCreateRequest } from "./validation";

const valid = {
  title: "Fix timeout on checkout",
  priority: 1,
  skill: "api",
  effortPoints: 3,
};

describe("validateCreateRequest", () => {
  it("accepts a valid payload and trims the title", () => {
    const result = validateCreateRequest({
      ...valid,
      title: "  Fix timeout on checkout  ",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.title).toBe("Fix timeout on checkout");
    }
  });

  it("rejects a non-object body", () => {
    const result = validateCreateRequest(["not", "an", "object"]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.fields.body).toBeDefined();
    }
  });

  it("rejects a short title", () => {
    const result = validateCreateRequest({ ...valid, title: "ab" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.fields.title).toMatch(/3 and 120/);
    }
  });

  it("rejects an invalid priority, skill, and effort together", () => {
    const result = validateCreateRequest({
      title: "Valid title here",
      priority: 4,
      skill: "backend",
      effortPoints: 0,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.fields.priority).toBeDefined();
      expect(result.failure.fields.skill).toBeDefined();
      expect(result.failure.fields.effortPoints).toBeDefined();
    }
  });

  it("rejects a non-integer effort value", () => {
    const result = validateCreateRequest({ ...valid, effortPoints: 2.5 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.fields.effortPoints).toBeDefined();
    }
  });
});
