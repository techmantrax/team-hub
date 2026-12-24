import { MongoClient, type Db } from "mongodb";
import mongoose from "mongoose";
import { getEnv } from "@/server/config/env";

/**
 * One MongoClient per server instance, shared by Better Auth (native driver)
 * and our Mongoose models. Kept on globalThis so dev hot-reload and warm
 * serverless invocations reuse the same connection pool.
 *
 * The database name comes from MONGODB_DB, not the URI, so the URI can stay the
 * plain Atlas string (its authSource is left untouched).
 */
type MongoHolder = { client: MongoClient; dbName: string; ready?: Promise<mongoose.Connection> };

const globalStore = globalThis as typeof globalThis & { __teamHubMongo?: MongoHolder };

function holder(): MongoHolder {
  if (!globalStore.__teamHubMongo) {
    const env = getEnv();
    globalStore.__teamHubMongo = {
      client: new MongoClient(env.MONGODB_URI, { appName: "team-hub", maxPoolSize: 10 }),
      dbName: env.MONGODB_DB,
    };
  }
  return globalStore.__teamHubMongo;
}

export function getMongoClient(): MongoClient {
  return holder().client;
}

export function getDb(): Db {
  const { client, dbName } = holder();
  return client.db(dbName);
}

/**
 * Connects once and returns the Mongoose connection for our database.
 * Safe to call on every request.
 */
export async function connectDb(): Promise<mongoose.Connection> {
  const store = holder();
  if (!store.ready) {
    store.ready = (async () => {
      await store.client.connect();
      if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) {
        mongoose.connection.setClient(store.client);
      }
      return mongoose.connection.useDb(store.dbName, { useCache: true });
    })().catch((error: unknown) => {
      store.ready = undefined;
      throw error;
    });
  }
  return store.ready;
}

export async function pingDb(): Promise<void> {
  await connectDb();
  await getDb().command({ ping: 1 });
}

export async function closeDbForTests(): Promise<void> {
  const store = globalStore.__teamHubMongo;
  if (store) {
    await mongoose.connection.close().catch(() => undefined);
    await store.client.close().catch(() => undefined);
    globalStore.__teamHubMongo = undefined;
  }
}
