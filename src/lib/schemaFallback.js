// Helpers for running the app against a Supabase project that has not had the
// latest migration applied yet (for example a Vercel preview pointed at the live
// database before 043 is applied). A select that names a new column is retried
// without it, so older data still loads instead of the whole page failing.

export function isMissingColumn(error) {
  if (!error) {
    return false;
  }
  if (error.code === '42703' || error.code === 'PGRST204') {
    return true;
  }
  return /column .* does not exist/i.test(error.message ?? '');
}

// Removes one column from a PostgREST select list, e.g.
// dropColumn('id, fee, city', 'fee') -> 'id, city'.
export function dropColumn(select, column) {
  return select
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== column)
    .join(', ');
}

// Runs buildQuery(select); if the database does not have `column` yet, runs it
// again without that column. Returns the usual { data, error }.
export async function selectWithFallback(buildQuery, select, column) {
  const first = await buildQuery(select);
  if (!isMissingColumn(first.error)) {
    return first;
  }
  return buildQuery(dropColumn(select, column));
}
