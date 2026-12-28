import mongoose from "mongoose";
import BillingOrder from "../src/models/BillingOrder";
import ContractReport from "../src/models/ContractReport";
import EmailVerificationToken from "../src/models/EmailVerificationToken";
import PaddleEvent from "../src/models/PaddleEvent";
import PaymentIntent from "../src/models/PaymentIntent";
import PaystackEvent from "../src/models/PaystackEvent";
import ScanCreditGrant from "../src/models/ScanCreditGrant";
import Team from "../src/models/Team";
import TeamInvitation from "../src/models/TeamInvitation";
import User from "../src/models/User";

const EXPECTED_DATABASE = "contractclear-test";
const CHECK_COLLECTION = "_test_connectivity_checks";
type ScratchRecord = { _id: mongoose.Types.ObjectId; phase: string; synthetic: boolean };
const models = [
  BillingOrder,
  ContractReport,
  EmailVerificationToken,
  PaddleEvent,
  PaymentIntent,
  PaystackEvent,
  ScanCreditGrant,
  Team,
  TeamInvitation,
  User,
];

type IndexDescription = {
  key: Record<string, number | "text" | "2dsphere">;
  name?: string;
  unique?: boolean;
  sparse?: boolean;
  expireAfterSeconds?: number;
  partialFilterExpression?: Record<string, unknown>;
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function indexMatches(expected: IndexDescription, actual: IndexDescription): boolean {
  return canonical(expected.key) === canonical(actual.key)
    && (expected.unique ?? false) === (actual.unique ?? false)
    && (expected.sparse ?? false) === (actual.sparse ?? false)
    && (expected.expireAfterSeconds ?? null) === (actual.expireAfterSeconds ?? null)
    && canonical(expected.partialFilterExpression ?? null) === canonical(actual.partialFilterExpression ?? null);
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required (value is never displayed).");

  // Refuse to run on any database other than the explicitly named isolated test DB.
  let target: URL;
  try {
    target = new URL(uri);
  } catch {
    throw new Error("MONGODB_URI is invalid; its value will not be displayed.");
  }
  const databaseName = decodeURIComponent(target.pathname.replace(/^\//, "").split("/")[0] ?? "");
  if (databaseName !== EXPECTED_DATABASE) {
    throw new Error(`Refusing to run: URI must target exactly the ${EXPECTED_DATABASE} database.`);
  }

  const runId = new mongoose.Types.ObjectId();
  let connected = false;
  let failed = false;
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: false });
    connected = true;
    const db = mongoose.connection.db;
    if (!db) throw new Error("MongoDB connected without an active database handle.");
    console.log(`Connectivity: OK (${EXPECTED_DATABASE})`);

    // Create only this dedicated scratch collection if absent. Never touches app records.
    const existing = await db.listCollections({ name: CHECK_COLLECTION }, { nameOnly: true }).toArray();
    if (existing.length === 0) await db.createCollection(CHECK_COLLECTION);
    const scratch = db.collection<ScratchRecord>(CHECK_COLLECTION);
    const session = await mongoose.startSession();
    let transactionError: unknown;
    try {
      await session.withTransaction(async () => {
        await scratch.insertOne({ _id: runId, phase: "created", synthetic: true }, { session });
        await scratch.updateOne({ _id: runId }, { $set: { phase: "updated" } }, { session });
      });
      const committed = await scratch.findOne({ _id: runId });
      if (!committed || committed.phase !== "updated" || committed.synthetic !== true) {
        throw new Error("Transaction commit verification failed.");
      }
      console.log("Replica-set transaction: OK (synthetic insert/update committed)");
    } catch (error) {
      transactionError = error;
    } finally {
      await session.endSession();
    }
    // Cleanup runs after either a successful commit or an aborted/failed transaction.
    await scratch.deleteOne({ _id: runId });
    const leftover = await scratch.findOne({ _id: runId }, { projection: { _id: 1 } });
    if (leftover) throw new Error("Synthetic verification record cleanup failed.");
    console.log("Synthetic transaction record cleanup: OK");
    if (transactionError) throw transactionError;

    const missing: string[] = [];
    for (const model of models) {
      const collectionName = model.collection.collectionName;
      const collection = db.collection(collectionName);
      const actual = await collection.listIndexes().toArray() as IndexDescription[];
      const expected = model.schema.indexes().map(([key, options]) => ({
        key: key as IndexDescription["key"],
        ...options,
      })) as IndexDescription[];
      for (const index of expected) {
        if (!actual.some((candidate) => indexMatches(index, candidate))) {
          missing.push(`${collectionName}.${index.name ?? canonical(index.key)}`);
        }
      }
    }
    if (missing.length) {
      failed = true;
      console.error(`Missing or mismatched application indexes (${missing.length}):`);
      for (const item of missing) console.error(`- ${item}`);
      console.error("Apply reviewed schema indexes to this test database, then rerun; this script does not create or alter indexes.");
    } else {
      console.log("Application indexes: OK (including contract report TTL on expireAt)");
    }
  } catch (error) {
    failed = true;
    const message = error instanceof Error ? error.message : "Unknown verification error";
    // Do not dump driver error objects: they can contain connection details.
    console.error(`MongoDB verification failed: ${message}`);
  } finally {
    if (connected) await mongoose.disconnect();
  }
  if (failed) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown verification error";
  console.error(`MongoDB verification failed: ${message}`);
  process.exitCode = 1;
});
