// Server-sent events: push changes to open browsers.
const clients = new Set();

export function addClient(res, user) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  const c = { res, user };
  clients.add(c);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  res.on('close', () => { clearInterval(ping); clients.delete(c); });
}

// to: function(user) => boolean
export function emit(type, data, to = () => true) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) {
    try { if (to(c.user)) c.res.write(msg); } catch { /* ignore */ }
  }
}

// lead changed: admins + the assigned agent
export const emitLead = (lead) =>
  emit('lead', { id: lead.id }, (u) => u.role === 'admin' || u.id === lead.agent_id);
export const emitUser = (userId, type, data) => emit(type, data, (u) => u.id === userId);
export const emitAdmins = (type, data) => emit(type, data, (u) => u.role === 'admin');
