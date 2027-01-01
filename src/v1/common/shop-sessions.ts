import { EventEmitter } from 'events';

const sessions = new EventEmitter();
sessions.setMaxListeners(0);

/** A shop's secret changed or the shop was removed: its PC must log in again. */
export const endShopSessions = (deviceId: string) => sessions.emit('end', deviceId);

export const onShopSessionsEnd = (handler: (deviceId: string) => void) =>
  sessions.on('end', handler);
