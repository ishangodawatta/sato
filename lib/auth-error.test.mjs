import assert from "node:assert/strict"
import { test } from "node:test"
import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, AuthUnknownError } from "@supabase/supabase-js"
import { isAuthUnavailable } from "./auth-error.ts"

test("treats outages, rate limits and network failures as unavailable", () => {
  for (const error of [
    new AuthRetryableFetchError("fetch failed", 0),
    new AuthRetryableFetchError("Service Unavailable", 503),
    new AuthApiError("Too many requests", 429, "over_request_rate_limit"),
    new AuthApiError("Internal error", 500, "unexpected_failure"),
    new AuthUnknownError("Unexpected token <", new SyntaxError()),
  ]) {
    assert.equal(isAuthUnavailable(error), true, `${error.name} ${error.status}`)
  }
})

test("treats a missing or refused session as signed out", () => {
  for (const error of [
    null,
    undefined,
    new AuthSessionMissingError(),
    new AuthApiError("Invalid refresh token", 400, "refresh_token_not_found"),
    new AuthApiError("Invalid JWT", 401, "bad_jwt"),
    new AuthApiError("Session not found", 403, "session_not_found"),
  ]) {
    assert.equal(isAuthUnavailable(error), false, String(error))
  }
})
