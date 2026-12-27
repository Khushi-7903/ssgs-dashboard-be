import { env } from "../config/env.js";

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Periodically pings the backend `/health` endpoint so Render's free-tier
 * instance receives external HTTP traffic before its 15-minute idle timeout.
 *
 * Activated only when `KEEP_ALIVE_URL` or Render's `RENDER_EXTERNAL_URL` is set.
 * @returns {() => void} Cleanup function to stop the interval on shutdown.
 */
export function startKeepAlive() {
  if (!env.keepAliveUrl) {
    return () => {};
  }

  const healthUrl = env.keepAliveUrl.endsWith("/health")
    ? env.keepAliveUrl
    : `${env.keepAliveUrl}/health`;

  const ping = async () => {
    try {
      const response = await fetch(healthUrl, {
        method: "GET",
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      });

      if (!response.ok) {
        console.warn(`[KeepAlive] Health ping returned ${response.status}`);
      }
    } catch (error) {
      console.warn(`[KeepAlive] Health ping failed: ${error.message}`);
    }
  };

  const intervalId = setInterval(ping, env.keepAliveIntervalMs);
  intervalId.unref();

  const minutes = Math.round(env.keepAliveIntervalMs / 60_000);
  console.log(`[KeepAlive] Scheduled health ping to ${healthUrl} every ${minutes}m`);

  return () => {
    clearInterval(intervalId);
  };
}
