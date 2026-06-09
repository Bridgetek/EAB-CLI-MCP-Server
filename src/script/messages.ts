import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { MessageDirection, MessageRecord, MessageStore, PendingRequest } from './types.js';

const DEFAULT_STORE: MessageStore = {
  serverName: 'EAB MCP server',
  messages: [],
  pendingRequests: [],
};

function cloneStore(store: MessageStore): MessageStore {
  return {
    serverName: store.serverName,
    messages: [...store.messages],
    pendingRequests: [...store.pendingRequests],
  };
}

export class MessageLogger {
  constructor(private readonly filePath: string) {}

  load(): MessageStore {
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<MessageStore>;
      return {
        serverName: parsed.serverName ?? DEFAULT_STORE.serverName,
        messages: Array.isArray(parsed.messages) ? (parsed.messages as MessageRecord[]) : [],
        pendingRequests: Array.isArray(parsed.pendingRequests) ? (parsed.pendingRequests as PendingRequest[]) : [],
      };
    } catch {
      this.save(DEFAULT_STORE);
      return cloneStore(DEFAULT_STORE);
    }
  }

  save(store: MessageStore): void {
    writeFileSync(this.filePath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  }

  append(direction: MessageDirection, source: string, payload: unknown): MessageRecord {
    const store = this.load();
    const record: MessageRecord = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      direction,
      source,
      payload,
    };
    store.messages.push(record);
    this.save(store);
    return record;
  }

  addPendingRequest(request: PendingRequest): PendingRequest {
    const store = this.load();
    store.pendingRequests.push(request);
    this.save(store);
    return request;
  }

  getPendingRequest(requestId: string): PendingRequest | undefined {
    const store = this.load();
    return store.pendingRequests.find((request) => request.requestId === requestId);
  }

  removePendingRequest(requestId: string): PendingRequest | undefined {
    const store = this.load();
    const index = store.pendingRequests.findIndex((request) => request.requestId === requestId);
    if (index < 0) {
      return undefined;
    }
    const [removed] = store.pendingRequests.splice(index, 1);
    this.save(store);
    return removed;
  }

  updatePendingRequest(updated: PendingRequest): void {
    const store = this.load();
    const index = store.pendingRequests.findIndex((request) => request.requestId === updated.requestId);
    if (index >= 0) {
      store.pendingRequests[index] = updated;
    } else {
      store.pendingRequests.push(updated);
    }
    this.save(store);
  }
}
