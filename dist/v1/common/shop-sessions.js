"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onShopSessionsEnd = exports.endShopSessions = void 0;
const events_1 = require("events");
const sessions = new events_1.EventEmitter();
sessions.setMaxListeners(0);
const endShopSessions = (deviceId) => sessions.emit('end', deviceId);
exports.endShopSessions = endShopSessions;
const onShopSessionsEnd = (handler) => sessions.on('end', handler);
exports.onShopSessionsEnd = onShopSessionsEnd;
//# sourceMappingURL=shop-sessions.js.map