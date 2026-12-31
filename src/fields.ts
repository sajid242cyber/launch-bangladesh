// Input attribute hints. In the standalone build the authoritative limits
// live in the data layer (src/api.ts) and the database checks
// (supabase/setup.sql), so form inputs spread an empty hint object.
const hint: Record<string, unknown> = new Proxy(
  {},
  { get: () => hint },
);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const FIELDS: any = hint;
