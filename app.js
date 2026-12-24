"use strict";

// cPanel's Node.js Application Manager launches this startup file under Passenger.
// Keep Next.js on its supported Node server and honor the port supplied by Passenger.
const port = Number.parseInt(process.env.PORT || "3000", 10);
const hostname = "0.0.0.0";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("cPanel must provide a valid TCP PORT for the Node.js application.");
}

async function start() {
  const [{ createServer }, { default: next }] = await Promise.all([
    import("node:http"),
    import("next"),
  ]);
  const app = next({
    dev: false,
    dir: __dirname,
    hostname,
    port,
  });
  await app.prepare();

  const handle = app.getRequestHandler();
  const server = createServer((request, response) => {
    void handle(request, response);
  });

  server.listen(port, hostname, () => {
    console.info(`[ContractClear AI] cPanel Node app listening on assigned port ${port}.`);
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
