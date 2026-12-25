"use strict";

// cPanel's Node.js Application Manager launches this startup file under Passenger.
// Keep Next.js on its supported Node server and honor the port supplied by Passenger.
const port = Number.parseInt(process.env.PORT || "3000", 10);
const hostname = "0.0.0.0";
const accessUser = process.env.CPANEL_TEST_USER?.trim();
const accessPassword = process.env.CPANEL_TEST_PASSWORD;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("cPanel must provide a valid TCP PORT for the Node.js application.");
}

function validTestCredentials() {
  if (!accessUser || !/^[A-Za-z0-9._-]{1,64}$/.test(accessUser) || !accessPassword) return false;
  const passwordBytes = Buffer.byteLength(accessPassword, "utf8");
  const containsControlCharacter = Array.from(accessPassword).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 0x20 || codePoint === 0x7f;
  });
  return passwordBytes >= 24 && passwordBytes <= 256 && !containsControlCharacter;
}

async function start() {
  if (!validTestCredentials()) {
    console.error("[ContractClear AI] cPanel startup requires CPANEL_TEST_USER and a 24-256 byte CPANEL_TEST_PASSWORD.");
    process.exitCode = 1;
    return;
  }

  const [{ createServer }, { createHash, timingSafeEqual }, { default: next }] = await Promise.all([
    import("node:http"),
    import("node:crypto"),
    import("next"),
  ]);
  const expectedCredentialDigest = createHash("sha256")
    .update(`${accessUser}:${accessPassword}`, "utf8")
    .digest();

  function isAuthorized(header) {
    if (typeof header !== "string" || header.length > 4_096) return false;
    const match = /^Basic\s+([A-Za-z0-9+/]+={0,2})$/i.exec(header);
    if (!match) return false;

    const encodedCredentials = match[1];
    const decodedCredentials = Buffer.from(encodedCredentials, "base64");
    const canonicalEncoding = decodedCredentials.toString("base64").replace(/=+$/, "");
    if (canonicalEncoding !== encodedCredentials.replace(/=+$/, "")) return false;

    const suppliedDigest = createHash("sha256").update(decodedCredentials).digest();
    return timingSafeEqual(suppliedDigest, expectedCredentialDigest);
  }

  const app = next({
    dev: false,
    dir: __dirname,
    hostname,
    port,
  });
  await app.prepare();

  const handle = app.getRequestHandler();
  const server = createServer((request, response) => {
    // Protect every page, static asset, API, and webhook on this cPanel test app.
    if (!isAuthorized(request.headers.authorization)) {
      response.writeHead(401, {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "WWW-Authenticate": 'Basic realm="ContractClear test", charset="UTF-8"',
        "X-Content-Type-Options": "nosniff",
      });
      response.end("Authentication required.");
      return;
    }
    void handle(request, response);
  });

  server.listen(port, hostname, () => {
    console.info(`[ContractClear AI] Restricted cPanel test app listening on assigned port ${port}.`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

start().catch((error) => {
  // Avoid printing provider errors, request data, or credentials into cPanel logs.
  console.error(`[ContractClear AI] cPanel startup failed (${error instanceof Error ? error.name : "unknown error"}).`);
  process.exitCode = 1;
});
