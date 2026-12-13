import mongoose from "mongoose";
import { env } from "./env.js";

/**
 * Connects to MongoDB using the URI configured in `.env` (`MONGODB_URI`).
 * Exits the process if the URI is missing or the initial connection fails.
 */
export async function connectDB() {
  if (!env.mongodbUri) {
    console.error("[DB] Missing MONGODB_URI in .env file.");
    process.exit(1);
  }

  mongoose.connection.on("connected", () => {
    console.log(`[DB] MongoDB connected: ${mongoose.connection.host}`);
  });

  mongoose.connection.on("error", (err) => {
    console.error(`[DB] MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("[DB] MongoDB disconnected.");
  });

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 10000,
    });
  } catch (error) {
    console.error(`[DB] Failed to connect to MongoDB: ${error.message}`);
    process.exit(1);
  }
}

export async function disconnectDB() {
  await mongoose.connection.close();
}
