export type ToolErrorCode =
  | "INVALID_INPUT"
  | "COFFEE_NOT_FOUND"
  | "RECIPE_NOT_FOUND"
  | "RECIPE_ALREADY_APPLIED"
  | "AIDEN_STATUS_UNKNOWN"
  | "AIDEN_API_ERROR"
  | "AIDEN_PROFILE_INVALID"
  | "AIDEN_PROFILE_NOT_FOUND"
  | "AIDEN_BACKUP_NOT_FOUND"
  | "OPERATION_IN_PROGRESS"
  | "OPERATION_UNKNOWN"
  | "DATABASE_ERROR"
  | "PROPOSAL_INVALID"
  | "PROPOSAL_SET_TOO_SIMILAR"
  | "INTERNAL_ERROR";

export class ToolError extends Error {
  readonly code: ToolErrorCode;
  readonly details: Record<string, unknown>;
  readonly recoverable: boolean;
  readonly recoveryHints: string[];

  constructor(
    code: ToolErrorCode,
    message: string,
    details: Record<string, unknown> = {},
    recoverable = false,
    recoveryHints: string[] = [],
  ) {
    super(message);
    this.name = "ToolError";
    this.code = code;
    this.details = details;
    this.recoverable = recoverable;
    this.recoveryHints = recoveryHints;
  }
}

export function asToolError(error: unknown): ToolError {
  if (error instanceof ToolError) return error;
  if (error instanceof Error && error.name === "ZodError" && Array.isArray((error as { issues?: unknown }).issues)) {
    const issues = (error as unknown as { issues: Array<{ path: PropertyKey[]; message: string }> }).issues
      .slice(0, 10)
      .map((issue) => ({ path: issue.path.map(String).join("."), message: issue.message }));
    return new ToolError("INVALID_INPUT", "Wejście nie przeszło walidacji schematu.", { issues }, true, [
      "Popraw wskazane pola i wywołaj narzędzie ponownie. Parametry parzenia nie mają wartości domyślnych: podaj każdy jawnie.",
    ]);
  }
  if (error instanceof Error) {
    return new ToolError("INTERNAL_ERROR", error.message, {}, true, [
      "Sprawdź log operacji i spróbuj ponownie.",
    ]);
  }
  return new ToolError("INTERNAL_ERROR", String(error));
}

export function errorResult(error: unknown) {
  const normalized = asToolError(error);
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          code: normalized.code,
          message: normalized.message,
          details: normalized.details,
          recoverable: normalized.recoverable,
          recoveryHints: normalized.recoveryHints,
        }),
      },
    ],
  };
}
