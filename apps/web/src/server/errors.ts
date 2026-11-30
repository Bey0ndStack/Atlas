/** Domain errors. Route handlers and actions map these to user-facing messages; nothing else leaks. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Also used for "exists but you may not see it", so IDs from other tenants are indistinguishable. */
export class NotFoundError extends AppError {
  constructor(what = "Resource") {
    super("not_found", `${what} not found`);
  }
}
export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to do that") {
    super("forbidden", message);
  }
}
export class ValidationError extends AppError {
  constructor(
    message: string,
    public readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super("validation", message);
  }
}
export class ConflictError extends AppError {
  constructor(message: string) {
    super("conflict", message);
  }
}
export class EntitlementError extends AppError {
  constructor(message: string) {
    super("entitlement", message);
  }
}
export class RateLimitError extends AppError {
  constructor(public readonly retryAfterSeconds: number) {
    super("rate_limited", "Too many attempts. Please wait and try again.");
  }
}
export class AuthError extends AppError {
  constructor(message = "Invalid email or password") {
    super("auth", message);
  }
}
