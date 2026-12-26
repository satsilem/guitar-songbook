// Creates the one account or changes its PIN, signs out every device and lifts a sign-in block.
// Run it in your own terminal: npm run set-pin
import { createInterface } from "node:readline";
import pg from "pg";
import { hashPassword, pinProblem } from "../src/lib/password.ts";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
const input = createInterface({ input: process.stdin, output: process.stdout });
const lines = input[Symbol.asyncIterator]();
const terminal = input as unknown as { _writeToOutput: (text: string) => void };
const show = terminal._writeToOutput;

async function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);
  // While hidden, readline writes nothing back, so the typed characters never appear.
  terminal._writeToOutput = hidden ? () => {} : show;
  const { value, done } = await lines.next();
  terminal._writeToOutput = show;
  if (hidden) process.stdout.write("\n");
  if (done) throw new Error("No input.");
  return value;
}

async function main() {
  await client.connect();
  const { rows } = await client.query('SELECT id, email FROM "user" ORDER BY "createdAt"');
  if (rows.length > 1) throw new Error("More than one account exists; this app expects one.");

  let email: string = rows[0]?.email;
  if (email) console.log(`Account: ${email}`);
  else email = (await ask("Email: ")).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error("That is not an email address.");

  const pin = await ask("New 6-digit PIN (hidden): ", true);
  const problem = pinProblem(pin);
  if (problem) throw new Error(problem);
  if ((await ask("Again: ", true)) !== pin) throw new Error("The two PINs differ.");
  const hash = await hashPassword(pin);

  await client.query("BEGIN");
  const id =
    rows[0]?.id ??
    (
      await client.query(
        `INSERT INTO "user" ("name", "email", "emailVerified") VALUES ('Owner', $1, true) RETURNING id`,
        [email],
      )
    ).rows[0].id;
  await client.query(`DELETE FROM "account" WHERE "userId" = $1 AND "providerId" = 'credential'`, [id]);
  await client.query(
    `INSERT INTO "account" ("accountId", "providerId", "userId", "password", "updatedAt")
     VALUES ($1::text, 'credential', $1::uuid, $2, now())`,
    [id, hash],
  );
  const { rowCount } = await client.query('DELETE FROM "session" WHERE "userId" = $1', [id]);
  await client.query("DELETE FROM sign_in_tries");
  await client.query("COMMIT");
  console.log(`PIN saved. Signed out ${rowCount} session(s).`);
}

try {
  await main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  input.close();
  await client.end();
}
