import dotenv from "dotenv";

dotenv.config();

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  mongodbUri: process.env.MONGODB_URI || "",
  jwtSecret: process.env.JWT_SECRET || "",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  keepAliveUrl: (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, ""),
  keepAliveIntervalMs: Number(process.env.KEEP_ALIVE_INTERVAL_MS) || 10 * 60 * 1000,
};

export const validateEnv = () => {
  if (env.nodeEnv === "production") {
    const missing = [];
    if (!env.mongodbUri) missing.push("MONGODB_URI");
    if (!env.clientUrl) missing.push("CLIENT_URL");
    if (!env.jwtSecret || env.jwtSecret.length < 32) {
      missing.push("JWT_SECRET (must be at least 32 characters)");
    }
    if (missing.length > 0) {
      throw new Error(
        `Invalid production environment configuration: ${missing.join(", ")}`
      );
    }
  } else if (!env.jwtSecret || env.jwtSecret.length < 32) {
    console.warn(
      "[Env] Warning: JWT_SECRET is missing or shorter than 32 characters. Use a strong secret in production."
    );
  }
};
