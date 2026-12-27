const clientsByUser = new Map();

const writeEvent = (res, event, data) => {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
};

export const registerSseClient = ({ userId, role, req, res }) => {
  const key = String(userId);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  const client = { userId: key, role: Number(role), res };
  if (!clientsByUser.has(key)) {
    clientsByUser.set(key, new Set());
  }
  clientsByUser.get(key).add(client);

  writeEvent(res, "connected", { userId: key });

  const heartbeat = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    const set = clientsByUser.get(key);
    if (set) {
      set.delete(client);
      if (set.size === 0) {
        clientsByUser.delete(key);
      }
    }
  });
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
