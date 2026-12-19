import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 5,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const msg = err?.message ?? '';
      const isIdleDisconnect =
        msg.includes('Connection terminated unexpectedly') ||
        msg.includes('terminating connection') ||
        err?.code === 'ECONNRESET' ||
        err?.code === 'ETIMEDOUT' ||
        err?.code === '57P01';

      if (isIdleDisconnect) {
        // pg automatically evicts the dead client and opens a fresh one on the next query
        console.warn(`Idle SQL pool client disconnected (${err?.code || 'terminated'}); pool will reconnect on next query.`);
        return;
      }

      console.error('Unexpected error on idle SQL pool client:', err.message);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
