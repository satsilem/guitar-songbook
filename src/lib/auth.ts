import "server-only";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { pool, query } from "./db";
import { hashPassword, PIN_LENGTH, verifyPassword } from "./password";

const DAY = 60 * 60 * 24;
const origins = [process.env.BETTER_AUTH_URL, ...(process.env.TRUSTED_ORIGINS ?? "").split(",")];

const SIGN_IN = "/sign-in/email";
const WRONG_PINS_PER_HOUR = 10;

/**
 * Counts a try before the PIN is checked, in one statement, so parallel tries cannot slip
 * past the limit. Every address shares the count: a 6-digit PIN needs that.
 */
async function countTry(): Promise<number> {
  const [row] = await query<{ tries: number }>(
    `INSERT INTO sign_in_tries (tries) VALUES (1)
     ON CONFLICT (id) DO UPDATE SET
       tries = CASE WHEN sign_in_tries.started_at < now() - interval '1 hour'
                    THEN 1 ELSE sign_in_tries.tries + 1 END,
       started_at = CASE WHEN sign_in_tries.started_at < now() - interval '1 hour'
                         THEN now() ELSE sign_in_tries.started_at END
     RETURNING tries`,
  );
  return row.tries;
}

const logSignIn = (result: string) => console.info(`sign-in ${result} ${new Date().toISOString()}`);

// One account, no sign-up, a 6-digit PIN: see Sign-in in README.md.
export const auth = betterAuth({
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: origins.filter((origin): origin is string => Boolean(origin)),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: PIN_LENGTH,
    maxPasswordLength: PIN_LENGTH,
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(password, hash),
    },
  },
  // 30 days, renewed at most once a day while the app is used.
  session: { expiresIn: 30 * DAY, updateAge: DAY },
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: { [SIGN_IN]: { window: 60, max: 5 } },
  },
  verification: { storeIdentifier: "hashed" },
  advanced: {
    cookiePrefix: "gsa",
    useSecureCookies: process.env.NODE_ENV === "production",
    database: { generateId: "uuid" },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SIGN_IN || (await countTry()) <= WRONG_PINS_PER_HOUR) return;
      logSignIn("blocked");
      throw new APIError("TOO_MANY_REQUESTS", { code: "SIGN_IN_BLOCKED", message: "Too many wrong PINs" });
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SIGN_IN) return;
      const ok = Boolean(ctx.context.newSession);
      logSignIn(ok ? "ok" : "failed");
      // Only wrong PINs count.
      if (ok) await query("UPDATE sign_in_tries SET tries = greatest(tries - 1, 0)");
    }),
  },
  plugins: [nextCookies()], // last: it writes the cookies of server-side calls
});

export async function getSession() {
  return auth.api.getSession({
    headers: await headers(),
    // A page cannot write cookies. The play screen renews the session instead (Player.tsx).
    query: { disableRefresh: true },
  });
}

/**
 * Sends a visitor without a session in the database to the sign-in page. Every page and
 * every action checks the session itself; src/proxy.ts only looks at whether a cookie is there.
 */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
