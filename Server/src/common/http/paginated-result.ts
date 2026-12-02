export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

/**
 * Marker class used by the ResponseInterceptor to build { data: [], meta: {} }.
 */
export class PaginatedResult<T> {
  constructor(
    readonly items: T[],
    readonly meta: PageMeta,
  ) {}

  toEnvelope(): { data: T[]; meta: PageMeta } {
    return { data: this.items, meta: this.meta };
  }
}
