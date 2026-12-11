// Intentional best-effort calls (teardown, storage, telemetry).
//
// These are places where a failure must not interrupt the caller. Wrapping the
// call documents that choice and keeps an empty catch out of the source, where
// it is indistinguishable from an accidentally swallowed error.

export function bestEffort (fn) {
  try {
    return fn()
  } catch {
    return undefined
  }
}

// Explicit "this failure is expected and ignored" marker for a catch block.
//
// Some call sites cannot be wrapped in bestEffort() — because they return,
// break or assign from inside the try — but their failure still must not
// interrupt the caller. Calling ignoreError() documents that choice and keeps
// an empty catch out of the source, where it is indistinguishable from an
// accidentally swallowed error.
export function ignoreError () {}
