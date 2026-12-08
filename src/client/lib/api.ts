import type {
  BlanketResponse,
  ErrorResponse,
  HintRequest,
  HintResponse,
  InitResponse,
  JoinResponse,
  ProgressRequest,
  ShareResponse,
  SolveRequest,
  SolveResponse,
  VoteResponse,
  WarmupResponse,
  WeaverResponse,
} from '../../shared/api';

/** A failed call, with a message that's safe to show. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

function isErrorResponse(v: unknown): v is ErrorResponse {
  return typeof v === 'object' && v !== null && (v as { status?: unknown }).status === 'error';
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : {},
    });
  } catch {
    throw new ApiError("Couldn't reach the loom. Check your connection.", 0);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // fall through to the generic message below
  }
  if (!res.ok || isErrorResponse(body)) {
    const message = isErrorResponse(body) ? body.message : 'Something snagged. Try again.';
    throw new ApiError(message, res.status);
  }
  return body as T;
}

const post = <T>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const api = {
  init: () => call<InitResponse>('/api/init'),
  warmup: () => call<WarmupResponse>('/api/warmup'),
  progress: (body: ProgressRequest) => post<{ status: 'ok' }>('/api/progress', body),
  hint: (body: HintRequest) => post<HintResponse>('/api/hint', body),
  solve: (body: SolveRequest) => post<SolveResponse>('/api/solve', body),
  join: () => post<JoinResponse>('/api/join', {}),
  blanket: (month?: string) =>
    call<BlanketResponse>(`/api/blanket${month ? `?month=${encodeURIComponent(month)}` : ''}`),
  weaver: (username: string) => call<WeaverResponse>(`/api/weaver/${encodeURIComponent(username)}`),
  vote: () => call<VoteResponse>('/api/vote'),
  castVote: (motifId: string) => post<VoteResponse>('/api/vote', { motifId }),
  share: () => post<ShareResponse>('/api/share', {}),
};
