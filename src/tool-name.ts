/**
 * Parsing and validation of qualified tool names (`namespace.tool` or `namespace__tool`).
 */

import { ValidationError } from "./errors";

/** A validated tool name. */
export interface ParsedToolName {
  /** Server namespace, e.g. `github`. */
  namespace: string;
  /** Tool name within the namespace, e.g. `get_issue`. */
  name: string;
  /** Canonical qualified form sent to the gateway: `namespace.name`. */
  qualified: string;
}

const WHITESPACE = /\s/;

/**
 * Parses `namespace.tool` or `namespace__tool`. The namespace ends at the first separator
 * (whichever of `.` or `__` comes first), so tool names may themselves contain `.` or `__`.
 *
 * @throws {@link ValidationError} with code `invalid_tool_name` when the shape is wrong.
 */
export function parseToolName(input: unknown): ParsedToolName {
  if (typeof input !== "string") {
    throw invalid(`Tool name must be a string, got ${input === null ? "null" : typeof input}.`);
  }
  if (input === "" || WHITESPACE.test(input)) {
    throw invalid(
      `Invalid tool name ${JSON.stringify(input)}: it must not be empty or contain whitespace.`,
    );
  }
  const dot = input.indexOf(".");
  const underscores = input.indexOf("__");
  let index: number;
  let separatorLength: number;
  if (dot === -1 && underscores === -1) {
    throw invalid(
      `Invalid tool name ${JSON.stringify(input)}: expected "namespace.tool" or "namespace__tool".`,
    );
  }
  if (underscores === -1 || (dot !== -1 && dot < underscores)) {
    index = dot;
    separatorLength = 1;
  } else {
    index = underscores;
    separatorLength = 2;
  }
  const namespace = input.slice(0, index);
  const name = input.slice(index + separatorLength);
  if (namespace === "" || name === "") {
    throw invalid(
      `Invalid tool name ${JSON.stringify(input)}: namespace and tool name must both be non-empty.`,
    );
  }
  return { namespace, name, qualified: `${namespace}.${name}` };
}

function invalid(message: string): ValidationError {
  return new ValidationError(message, { code: "invalid_tool_name" });
}
