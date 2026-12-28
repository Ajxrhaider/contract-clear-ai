import { readFileSync } from "node:fs";
import { resolveSrv } from "node:dns/promises";
import dotenv from "dotenv";

const envPath = ".env.local";
const result = { errors: 0, warnings: 0 };

function report(label, status, detail = "") {
  console.log(`${status}: ${label}${detail ? ` — ${detail}` : ""}`);
  if (status === "FAIL") result.errors += 1;
  if (status === "WARN") result.warnings += 1;
}

let env;
try {
  env = dotenv.parse(readFileSync(envPath));
} catch {
  console.error(`FAIL: ${envPath} is missing or unreadable. Copy .env.example to .env.local first.`);
  process.exit(1);
}

const authSecret = env.AUTH_SECRET?.trim();
if (authSecret && authSecret.length >= 32) report("AUTH_SECRET", "PASS", "set with at least 32 characters (value hidden)");
else report("AUTH_SECRET", "FAIL", "set a stable, random local-only secret of at least 32 characters in .env.local");

const mongoUri = env.MONGODB_URI?.trim();
if (!mongoUri) {
  report("MONGODB_URI", "FAIL", "missing from .env.local");
} else {
  try {
    const uri = new URL(mongoUri);
    const database = decodeURIComponent(uri.pathname.replace(/^\//, "").split("/")[0] ?? "");
    if (database === "contractclear-test") report("MONGODB_URI database", "PASS", "targets contractclear-test (URI hidden)");
    else report("MONGODB_URI database", "WARN", "does not name contractclear-test; verify that this is an isolated test database (URI hidden)");

    if (uri.protocol === "mongodb+srv:") {
      const hostname = uri.hostname;
      try {
        const records = await resolveSrv(`_mongodb._tcp.${hostname}`);
        report("Atlas SRV DNS", records.length > 0 ? "PASS" : "FAIL", records.length > 0 ? "SRV records resolved (host and URI hidden)" : "no SRV records found");
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? String(error.code) : "DNS_ERROR";
        report("Atlas SRV DNS", "FAIL", `lookup failed (${code}); verify Atlas cluster hostname and local DNS (URI hidden)`);
      }
    } else if (uri.protocol === "mongodb:") {
      report("MongoDB URI scheme", "WARN", "mongodb:// URI; DNS SRV test skipped. Confirm replica-set options and test-cluster hosts.");
    } else {
      report("MongoDB URI scheme", "FAIL", "expected mongodb+srv:// or mongodb:// (URI hidden)");
    }
  } catch {
    report("MONGODB_URI format", "FAIL", "could not parse; check privately in .env.local (value hidden)");
  }
}

for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) {
  if (env[name]?.trim()) report(name, "PASS", "set (value hidden)");
  else report(name, "WARN", "not set; Google sign-in will not be enabled");
}

console.log("This check does not connect to MongoDB, authenticate credentials, inspect Atlas network access, or modify data.");
if (result.errors) {
  console.log(`Result: ${result.errors} item(s) need attention; ${result.warnings} warning(s).`);
  process.exitCode = 1;
} else {
  console.log(`Result: local configuration checks passed; ${result.warnings} warning(s). DNS success does not prove Atlas connectivity or credentials.`);
}
