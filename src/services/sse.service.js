const MAX_SSE_PER_USER = 5;
const clientsByUser = new Map();

const writeEvent = (res, event, data) => {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
};

const closeSseClient = (client) => {
  if (client.heartbeat) {
    clearInterval(client.heartbeat);
  }
  try {
    client.res.end();
  } catch {
    // Ignore already-closed stream
  }
};

export const registerSseClient = ({ userId, role, req, res }) => {
  const key = String(userId);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  if (!clientsByUser.has(key)) {
    clientsByUser.set(key, new Set());
  }
  const set = clientsByUser.get(key);

  while (set.size >= MAX_SSE_PER_USER) {
    const oldest = set.values().next().value;
    if (!oldest) break;
    set.delete(oldest);
    closeSseClient(oldest);
  }

  const client = { userId: key, role: Number(role), res, heartbeat: null };
  set.add(client);

  writeEvent(res, "connected", { userId: key });

  client.heartbeat = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      clearInterval(client.heartbeat);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(client.heartbeat);
    const activeSet = clientsByUser.get(key);
    if (activeSet) {
      activeSet.delete(client);
      if (activeSet.size === 0) {
        clientsByUser.delete(key);
      }
    }
  });
};

export const disconnectUserSse = (userId) => {
  const key = String(userId);
  const set = clientsByUser.get(key);
  if (!set) return;
  for (const client of set) {
    closeSseClient(client);
  }
  clientsByUser.delete(key);
};

export const emitToUser = (userId, event, data) => {
  const set = clientsByUser.get(String(userId));
  if (!set) return;
  for (const client of set) {
    try {
      writeEvent(client.res, event, data);
    } catch {
      // Ignore broken pipes; close handler cleans up
    }
  }
};

export const emitToRole = (role, event, data, { excludeUserId = null } = {}) => {
  const targetRole = Number(role);
  const excluded = excludeUserId ? String(excludeUserId) : null;
  for (const set of clientsByUser.values()) {
    for (const client of set) {
      if (client.role !== targetRole) continue;
      if (excluded && client.userId === excluded) continue;
      try {
        writeEvent(client.res, event, data);
      } catch {
        // Ignore broken pipes; close handler cleans up
      }
    }
  }
};
