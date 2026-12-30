/**
 * MongoDB connection management via Mongoose.
 */
import mongoose from "mongoose";
import env from "./env.js";

const DB_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

/** Return the human-readable Mongoose connection state for health checks. */
export function getDatabaseStatus() {
  return DB_STATES[mongoose.connection.readyState] || "unknown";
}

/** Connect to MongoDB with a 5-second server selection timeout. */
export async function connectDatabase() {
  try {
    const conn = await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return true;
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    return false;
  }
}

/** Gracefully close the active Mongoose connection during shutdown. */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}

