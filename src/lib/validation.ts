import {
  PRIORITIES,
  SKILLS,
  type CreateRequestInput,
  type Priority,
  type Skill,
} from "./types";

export interface ValidationFailure {
  error: string;
  fields: Record<string, string>;
}

export type ValidationResult =
  | { ok: true; data: CreateRequestInput }
  | { ok: false; failure: ValidationFailure };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPriority(value: unknown): value is Priority {
  return PRIORITIES.some((priority) => priority === value);
}

function isSkill(value: unknown): value is Skill {
  return SKILLS.some((skill) => skill === value);
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export function validateCreateRequest(body: unknown): ValidationResult {
  if (!isRecord(body)) {
    return {
      ok: false,
      failure: {
        error: "Request body must be a JSON object.",
        fields: { body: "Expected a JSON object." },
      },
    };
  }

  const fields: Record<string, string> = {};

  const title = body.title;
  if (typeof title !== "string") {
    fields.title = "Title is required and must be a string.";
  } else {
    const trimmed = title.trim();
    if (trimmed.length < 3 || trimmed.length > 120) {
      fields.title = "Title must be between 3 and 120 characters.";
    }
  }

  if (!isPriority(body.priority)) {
    fields.priority = "Priority must be 1, 2, or 3.";
  }

  if (!isSkill(body.skill)) {
    fields.skill = "Skill must be api, ui, data, or security.";
  }

  if (!isIntegerInRange(body.effortPoints, 1, 5)) {
    fields.effortPoints = "Effort points must be an integer from 1 to 5.";
  }

  if (Object.keys(fields).length > 0) {
    return {
      ok: false,
      failure: {
        error: "Validation failed.",
        fields,
      },
    };
  }

  return {
    ok: true,
    data: {
      title: (body.title as string).trim(),
      priority: body.priority as Priority,
      skill: body.skill as Skill,
      effortPoints: body.effortPoints as number,
    },
  };
}
