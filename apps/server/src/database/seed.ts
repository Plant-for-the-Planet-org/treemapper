/**
 * Seeds the rows the server looks up by name and that no migration creates.
 *
 * Today that is the three system workspaces. They are shared buckets, not
 * anyone's own workspace: onboarding, "Create project" and mobile sync put a
 * user's project inside one of them, found by slug. Deployed databases have
 * had them for years; a fresh local database has none, and onboarding then
 * fails with a 500.
 *
 * Safe to run again: a workspace whose slug already exists is left alone.
 *
 *   cd apps/server && npx ts-node src/database/seed.ts
 *
 * It refuses a non-local DATABASE_URL unless ALLOW_REMOTE_SEED=1 is set,
 * because the repo's .env has pointed at a shared database before.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import { inArray } from 'drizzle-orm';
import { Pool } from 'pg';
import * as dotenv from 'dotenv';
import { parseDatabaseConfig } from './database-url.parser';
import { workspace } from './schema';
import { generateUid } from '../util/uidGenerator';

dotenv.config();

const SYSTEM_WORKSPACES = [
  { slug: 'private-projects', name: 'Private Projects', type: 'private' },
  { slug: 'platform-projects', name: 'Platform Projects', type: 'platform' },
  { slug: 'development-projects', name: 'Development Projects', type: 'development' },
] as const;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

const main = async () => {
  const dbConfig = parseDatabaseConfig();

  if (!LOCAL_HOSTS.includes(dbConfig.host) && process.env.ALLOW_REMOTE_SEED !== '1') {
    console.error(
      `Refusing to seed ${dbConfig.host}: not a local database. ` +
      'Set ALLOW_REMOTE_SEED=1 if you really mean it.',
    );
    process.exit(1);
  }

  const pool = new Pool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.username,
    password: dbConfig.password,
    database: dbConfig.database,
    ssl: dbConfig.ssl,
  });
  const db = drizzle(pool);

  const slugs = SYSTEM_WORKSPACES.map((w) => w.slug);
  // Deleted rows count as present: the slug is unique, so a new row could
  // not be inserted anyway, and reviving one is a decision for a person.
  const existing = await db
    .select({ slug: workspace.slug, deletedAt: workspace.deletedAt })
    .from(workspace)
    .where(inArray(workspace.slug, slugs));
  const have = new Map(existing.map((row) => [row.slug, row]));

  for (const w of SYSTEM_WORKSPACES) {
    const row = have.get(w.slug);
    if (row) {
      console.log(`  ${w.slug}: already there${row.deletedAt ? ' (but soft-deleted)' : ''}`);
      continue;
    }
    await db
      .insert(workspace)
      .values({ uid: generateUid('work'), slug: w.slug, name: w.name, type: w.type })
      .onConflictDoNothing({ target: workspace.slug });
    console.log(`  ${w.slug}: created`);
  }

  await pool.end();
};

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
