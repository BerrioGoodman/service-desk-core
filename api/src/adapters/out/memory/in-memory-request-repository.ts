/**
 * Adaptador en memoria del puerto RequestRepository. Se usa en pruebas: es rápido y no necesita
 * Docker. Cumple el mismo contrato que el adaptador de DynamoDB (ver request-repository.contract.ts).
 */
import {
  ConcurrencyError,
  InvalidCursorError,
  assertSameTenant,
  type ListRequestsQuery,
  type Page,
  type RequestRepository,
} from '../../../application/ports/request-repository.js';
import type { ServiceRequest } from '../../../domain/request.js';

interface MemoryCursor {
  readonly tenantId: string;
  readonly lastId: string;
}

export class InMemoryRequestRepository implements RequestRepository {
  /** Llave compuesta filial + id, igual que en DynamoDB: el mismo id en otra filial es otro registro. */
  private readonly items = new Map<string, ServiceRequest>();

  async create(tenantId: string, request: ServiceRequest): Promise<void> {
    assertSameTenant(tenantId, request);
    const key = this.key(tenantId, request.id);
    if (this.items.has(key)) {
      throw new Error(`Ya existe la solicitud ${request.id}.`);
    }
    this.items.set(key, structuredClone(request));
  }

  async getById(tenantId: string, id: string): Promise<ServiceRequest | undefined> {
    const found = this.items.get(this.key(tenantId, id));
    return found && structuredClone(found);
  }

  async list(tenantId: string, query: ListRequestsQuery): Promise<Page<ServiceRequest>> {
    const lastId = query.cursor === undefined ? undefined : this.decodeCursor(query.cursor, tenantId);

    // Los ids son ULID: ordenarlos como texto equivale a ordenarlos por fecha de creación.
    const matching = [...this.items.values()]
      .filter((r) => r.tenantId === tenantId && (query.status === undefined || r.status === query.status))
      .sort((a, b) => b.id.localeCompare(a.id))
      .filter((r) => lastId === undefined || r.id < lastId);

    const items = matching.slice(0, query.limit).map((r) => structuredClone(r));
    const last = items.at(-1);
    const hasMore = matching.length > query.limit;

    return {
      items,
      ...(hasMore && last && { nextCursor: this.encodeCursor({ tenantId, lastId: last.id }) }),
    };
  }

  async save(tenantId: string, request: ServiceRequest, expectedVersion: number): Promise<void> {
    assertSameTenant(tenantId, request);
    const key = this.key(tenantId, request.id);
    const current = this.items.get(key);
    if (current === undefined || current.version !== expectedVersion) {
      throw new ConcurrencyError(request.id);
    }
    this.items.set(key, structuredClone(request));
  }

  private key(tenantId: string, id: string): string {
    return `${tenantId}#${id}`;
  }

  private encodeCursor(cursor: MemoryCursor): string {
    return Buffer.from(JSON.stringify(cursor)).toString('base64url');
  }

  private decodeCursor(cursor: string, tenantId: string): string {
    try {
      const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<MemoryCursor>;
      if (parsed.tenantId === tenantId && typeof parsed.lastId === 'string') {
        return parsed.lastId;
      }
    } catch {
      // cae al error de abajo
    }
    throw new InvalidCursorError();
  }
}
