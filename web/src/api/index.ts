import type { Api } from './api';
import { createHttpApi } from './http';

let instance: Api | null = null;

export const MOCK = import.meta.env.VITE_MOCK === '1';

/** Pick the API implementation once at startup (the mock is a separate chunk, loaded only when enabled). */
export async function initApi(): Promise<Api> {
  if (instance) return instance;
  if (MOCK) {
    const { createMockApi } = await import('../mock/mockApi');
    instance = createMockApi();
  } else instance = createHttpApi(import.meta.env.VITE_API_BASE ?? '');
  return instance;
}

export function api(): Api {
  if (!instance) throw new Error('initApi() first');
  return instance;
}

/** Tests / storybook-like harnesses. */
export function setApi(a: Api) {
  instance = a;
}
