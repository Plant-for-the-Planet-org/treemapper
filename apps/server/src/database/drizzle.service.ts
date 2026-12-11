import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { DatabaseConfig } from './database.config';
import * as schema from './schema';

// Pool limits. Every value can be tuned per deploy without a code change.
//
// - max: connections held by this process. The Heroku Postgres plan caps the
//   total across every dyno and tool, so raise it only with the plan in mind.
// - connectionTimeoutMillis: how long a request waits for a free connection.
//   pg's default is 0, which waits forever, so a burst that exhausts the pool
//   used to hang every later request until restart instead of failing fast.
// - statement_timeout / idle_in_transaction_session_timeout: server-side caps,
//   so one runaway query or a transaction left open cannot hold a connection
//   (and its row locks) indefinitely.
const envInt = (name: string, fallback: number): number => {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

@Injectable()
export class DrizzleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DrizzleService.name);
  private _pool: Pool;
  private _db: ReturnType<typeof drizzle>;

  constructor(private readonly dbConfig: DatabaseConfig) {}

  async onModuleInit() {
    console.log(`Connecting to database at ${this.dbConfig.host}:${this.dbConfig.port}/${this.dbConfig.database} (SSL: ${JSON.stringify(this.dbConfig.ssl)})`);

    this._pool = new Pool({
      host: this.dbConfig.host,
      port: this.dbConfig.port,
      user: this.dbConfig.username,
      password: this.dbConfig.password,
      database: this.dbConfig.database,
      ssl: this.dbConfig.ssl,
      max: envInt('DB_POOL_MAX', 10),
      idleTimeoutMillis: envInt('DB_POOL_IDLE_TIMEOUT_MS', 30_000),
      connectionTimeoutMillis: envInt('DB_POOL_CONNECTION_TIMEOUT_MS', 10_000),
      statement_timeout: envInt('DB_STATEMENT_TIMEOUT_MS', 60_000),
      idle_in_transaction_session_timeout: envInt('DB_IDLE_IN_TRANSACTION_TIMEOUT_MS', 60_000),
    });

    // Without a listener, an error on an idle pooled client (database restart,
    // failover, a dropped connection) is an unhandled 'error' event, and Node
    // exits. The broken client is already removed from the pool; logging is all
    // that is needed, and the next query opens a fresh connection.
    this._pool.on('error', (error) => {
      this.logger.error(`Idle database client error: ${error.message}`);
    });

    this._db = drizzle(this._pool, { schema });
  }

  async onModuleDestroy() {
    await this._pool.end();
  }

  get db(): ReturnType<typeof drizzle> {
    return this._db;
  }
}