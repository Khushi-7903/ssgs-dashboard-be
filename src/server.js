import app from "./app.js";
import { env, validateEnv } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { startKeepAlive } from "./utils/keepAlive.js";

async function startServer() {
  validateEnv();
  await connectDB();

  let stopKeepAlive = () => {};
  const server = app.listen(env.port, () => {
    console.log(`[Server] Running in ${env.nodeEnv} mode on port ${env.port}`);
    stopKeepAlive = startKeepAlive();
  });

  const shutdown = async (signal) => {
    console.log(`[Server] ${signal} received. Closing gracefully...`);
    stopKeepAlive();
    server.close(async () => {
      await disconnectDB();
      // await disconnectDB();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

startServer();
