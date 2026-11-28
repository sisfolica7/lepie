import "server-only";
import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __sql?: Sql };

// int8 (bigint, count) comes back as a plain number; rupiah amounts fit easily.
// prepare:false keeps it working behind Supabase's transaction pooler.
export const sql: Sql =
  g.__sql ??
  (g.__sql = postgres(process.env.DATABASE_URL || "postgres://localhost:5432/lepie", {
    prepare: false,
    max: 5,
    onnotice: () => {},
    types: {
      bigint: {
        to: 20,
        from: [20],
        parse: (x: string) => Number(x),
        serialize: (x: number) => String(x),
      },
    },
  }));
