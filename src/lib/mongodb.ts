import mongoose from "mongoose";

type MongooseCache = {
  connection: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};

declare global {
  var __contractClearMongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache =
  globalThis.__contractClearMongooseCache ??
  (globalThis.__contractClearMongooseCache = {
    connection: null,
    promise: null,
  });

/**
 * Connect to MongoDB once per Node.js process / serverless isolate.
 * The global cache prevents hot-reload connection storms during development.
 */
export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cache.connection) {
    return cache.connection;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not configured. Add a MongoDB connection string to the server environment.",
    );
  }

  if (!cache.promise) {
    cache.promise = mongoose.connect(uri, {
      bufferCommands: false,
      maxPoolSize: 10,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 10_000,
      // TTL expiry depends on schema indexes being present in MongoDB.
      // Set MONGOOSE_AUTO_INDEX=false only after indexes are applied by a migration.
      autoIndex: process.env.MONGOOSE_AUTO_INDEX !== "false",
    });
  }

  try {
    cache.connection = await cache.promise;
    return cache.connection;
  } catch (error) {
    cache.promise = null;
    throw error;
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI);
}
