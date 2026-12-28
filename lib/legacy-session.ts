// Where supabase-js kept the session before this app moved it to cookies. The middle
// part is the Supabase project reference, which may since have changed.
const LEGACY_SESSION_KEY = /^sb-.+-auth-token(-code-verifier|-user)?$/

/** Removes sessions left in local storage, where they are no longer used but still hold tokens. */
export function removeLegacySessions(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
  for (const key of keys) {
    if (key !== null && LEGACY_SESSION_KEY.test(key)) storage.removeItem(key)
  }
}
