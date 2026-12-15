import fs from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from './schema.js';
import { config } from '../config.js';

export type AppDatabase = LibSQLDatabase<typeof schema>;

export interface DbContext {
  client: Client;
  db: AppDatabase;
  close: () => void;
}

export function createDatabase(dbPath: string = config.dbPath): DbContext {
  if (dbPath === config.dbPath && config.tursoUrl) {
    const client = createClient({
      url: config.tursoUrl,
      authToken: config.tursoAuthToken || undefined,
    });
    const db = drizzle(client, { schema });
    return { client, db, close: () => client.close() };
  }

  const isMemory = dbPath === ':memory:';
  let url = ':memory:';

  if (!isMemory) {
    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    url = `file:${resolved}`;
  }

  const client = createClient({ url });
  const db = drizzle(client, { schema });

  return {
    client,
    db,
    close: () => client.close(),
  };
}

let defaultCtx: DbContext | null = null;

export function getDefaultDb(): DbContext {
  if (!defaultCtx) {
    defaultCtx = createDatabase();
  }
  return defaultCtx;
}
