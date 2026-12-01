/**
 * Creates (or resets the password of) the owner login.
 *   pnpm seed:owner owner@example.com "Owner Name" 'a-strong-password'
 * Reads DATABASE_URL from .env.local, or from the environment if set.
 * Point DATABASE_URL at the Neon `main` branch to create the production owner.
 */
import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { Pool } from "pg";

config({ path: ".env.local" });

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password) {
    console.error('Usage: pnpm seed:owner <email> "<name>" <password>');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const hash = await hashPassword(password);
    const existing = await client.query<{ id: string }>(
      'SELECT id FROM "user" WHERE email = $1',
      [email.toLowerCase()],
    );
    let userId = existing.rows[0]?.id;
    if (!userId) {
      userId = randomUUID();
      await client.query(
        'INSERT INTO "user" (id, name, email, email_verified, role, active) VALUES ($1, $2, $3, true, \'owner\', true)',
        [userId, name, email.toLowerCase()],
      );
    }
    // The seeded login is always the owner and is switched on (ADR 0013)
    await client.query(`UPDATE "user" SET role = 'owner', active = true WHERE id = $1`, [userId]);
    const updated = await client.query(
      "UPDATE account SET password = $1, updated_at = now() WHERE user_id = $2 AND provider_id = 'credential'",
      [hash, userId],
    );
    if (updated.rowCount === 0) {
      await client.query(
        "INSERT INTO account (id, account_id, provider_id, user_id, password) VALUES ($1, $2, 'credential', $2, $3)",
        [randomUUID(), userId, hash],
      );
    }
    await client.query("COMMIT");
    console.log(existing.rows[0] ? `Password reset for ${email}` : `Owner created: ${email}`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
