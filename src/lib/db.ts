import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

// One pool, kept across hot reloads in development.
const globalForPool = globalThis as unknown as { pgPool?: Pool };

function newPool(): Pool {
  const made = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  // The database closes idle connections. Without a listener that is an uncaught exception.
  made.on("error", (error) => console.error("idle database connection lost:", error.message));
  // On Vercel: closes idle connections before the server is paused, or the next request gets a dead one.
  attachDatabasePool(made);
  return made;
}

export const pool = globalForPool.pgPool ?? newPool();

if (process.env.NODE_ENV !== "production") globalForPool.pgPool = pool;

export async function query<T extends QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await pool.query<T>(text, params)).rows;
}

/** Runs `work` in one transaction: all of it is written or none. Lock songs before lists, or two can wait for each other. */
export async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
