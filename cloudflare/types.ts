export interface CloudflareKVNamespace {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
  delete?(key: string): Promise<void>;
}

export interface CloudflareAssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

export interface CloudflareEnv {
  ADMIN_PASSWORD?: string;
  ADMIN_PASSWORD_HASH?: string;
  SESSION_SECRET?: string;
  VAULTS_KV?: CloudflareKVNamespace;
  ASSETS?: CloudflareAssetsBinding;
}

export interface CloudflareExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface CloudflarePagesContext {
  request: Request;
  env: CloudflareEnv;
  params: Record<string, string | string[]>;
  next: (input?: Request | string, init?: RequestInit) => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
}
