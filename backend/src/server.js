/**
 * Server entry point: validates configuration, connects to MongoDB, starts HTTP server,
 * and handles graceful shutdown on SIGINT/SIGTERM.
 */
import app from "./app.js";
import env from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/db.js";

let server;

/** Validate required secrets, connect to MongoDB, and bind the Express listener. */
async function startServer() {
  if (env.jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }
  await connectDatabase();

  server = app.listen(env.port, () => {
    console.log(`BookNest API running on http://localhost:${env.port} (${env.nodeEnv})`);
  });
}

/** Close active HTTP connections and disconnect Mongoose before exiting. */
async function shutdown(signal) {
  console.log(`${signal} received. Shutting down gracefully...`);
  if (server) {
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  } else {
    await disconnectDatabase();
    process.exit(0);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();

