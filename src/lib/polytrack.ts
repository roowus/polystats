/**
 * PolyTrack API client (game version 0.6.x, "v6" API).
 *
 * The PolyTrack leaderboard API lives at https://vps.kodub.com/v6/ and only
 * accepts requests whose `Origin` header is the game's own origin
 * (https://app-polytrack.kodub.com). Requests from any other origin receive
 * HTTP 403, so PolyStats routes every call through a CORS proxy that sets the
 * correct Origin header. That proxy is the separate `roowus/polystats-proxy`
 * repository (a Cloudflare Worker); it is not in this repo.
 *
 * Proxy URL resolution order:
 *   1. localStorage key `polystats_proxy_url`  (runtime override)
 *   2. build-time env var `VITE_PROXY_URL`
 *   3. DEFAULT_PROXY_URL
 */

export const API_VERSION = '0.6.3';

export const API_ORIGIN = 'https://vps.kodub.com';
export const API_BASE = `${API_ORIGIN}/v6/`;

/** The game origin the API requires; the proxy must send this as `Origin`. */
export const GAME_ORIGIN = 'https://app-polytrack.kodub.com';

export const DEFAULT_PROXY_URL = 'https://polystats-proxy.roowus.workers.dev/?url=';

export const PROXY_STORAGE_KEY = 'polystats_proxy_url';

/** Resolve the proxy URL to use (see module docblock). */
export function getProxyUrl(): string {
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(PROXY_STORAGE_KEY) : null;
    if (stored) return stored;
  } catch {
    // localStorage unavailable (e.g. tests / privacy mode) — fall through.
  }
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return env?.VITE_PROXY_URL || DEFAULT_PROXY_URL;
}

/** Allow tests (or a settings UI) to override the proxy. */
export function setProxyUrl(url: string | null): void {
  try {
    if (url === null) localStorage.removeItem(PROXY_STORAGE_KEY);
    else localStorage.setItem(PROXY_STORAGE_KEY, url);
  } catch {
    // Ignore storage failures; the next getProxyUrl() call falls back.
  }
}

/** Wrap a target API URL with the CORS proxy, as the components expect. */
export function proxyUrl(targetUrl: string): string {
  return `${getProxyUrl()}${encodeURIComponent(targetUrl)}`;
}

// ---------------------------------------------------------------------------
// URL builders — every returned string is already wrapped in the proxy.
// ---------------------------------------------------------------------------

export interface LeaderboardParams {
  trackId: string;
  skip?: number;
  amount?: number;
  onlyVerified?: boolean;
  /** SHA-256 hash of a user token, used to locate that user's entry. */
  userTokenHash?: string;
}

export function buildLeaderboardUrl({
  trackId,
  skip = 0,
  amount = 10,
  onlyVerified = false,
  userTokenHash,
}: LeaderboardParams): string {
  let url =
    `${API_BASE}leaderboard?version=${API_VERSION}` +
    `&trackId=${encodeURIComponent(trackId)}` +
    `&skip=${skip}&amount=${amount}&onlyVerified=${onlyVerified}`;
  if (userTokenHash) url += `&userTokenHash=${encodeURIComponent(userTokenHash)}`;
  return proxyUrl(url);
}

export function buildUserUrl(userToken: string): string {
  return proxyUrl(`${API_BASE}user?version=${API_VERSION}&userToken=${encodeURIComponent(userToken)}`);
}

export function buildRecordingsUrl(ids: number[]): string {
  return proxyUrl(`${API_BASE}recordings?version=${API_VERSION}&ids=${ids.join(',')}`);
}

export function buildTrackOfTheWeekUrl(): string {
  return proxyUrl(`${API_BASE}trackOfTheWeek?version=${API_VERSION}`);
}

// ---------------------------------------------------------------------------
// Data types (normalised to the field names the UI already consumes).
// ---------------------------------------------------------------------------

export interface LeaderboardEntry {
  id: number;
  userId: string;
  /** Normalised from the API's `nickname`. */
  name: string;
  /** Normalised from the API's `carStyle` — four concatenated RRGGBB hex colors. */
  carColors: string;
  nickname?: string;
  countryCode?: string | null;
  /** Raw serialized car style as returned by the API. */
  carStyle?: string;
  /** Race time in milliseconds (the API calls this field `frames`). */
  frames: number;
  verifiedState?: number;
  position?: number;
  rank?: number;
  percent?: number;
  wrTime?: number;
  wrTimeGap?: number;
  wrPercentGap?: number;
}

export interface LeaderboardData {
  total: number;
  entries: LeaderboardEntry[];
  userEntry: LeaderboardEntry | null;
}

export interface UserBasicData {
  name: string;
  carColors: string;
  isVerifier: boolean | 'N/A';
  nickname?: string;
  countryCode?: string | null;
  carStyle?: string;
  isVerifierRaw?: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** SHA-256 of a string, hex encoded (used to derive user IDs from tokens). */
export async function sha256Hex(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Decode the serialized `carStyle` field into the legacy 24-char hex format
 * expected by the UI (four concatenated RRGGBB colors).
 *
 * Binary layout (16 bytes, base64url encoded by the API), taken from PolyTrack's
 * own `serializeBinary`:
 *   [0]  version (0)
 *   [1]  pattern, [2] rims, [3] exhaust
 *   [4..6]   primary (body)
 *   [7..9]   secondary
 *   [10..12] frame
 *   [13..15] rims
 *
 * Two details matter and both were wrong before:
 *
 *  - The API uses base64**url**, so `-` and `_` appear in real styles. `atob`
 *    rejects those characters and throws, which silently produced default
 *    colours for the majority of players. Translate to standard base64 first.
 *  - Each colour is written little-endian as [low, mid, high], i.e. B, G, R.
 *    Reading those bytes as R, G, B swaps red and blue, turning a cyan car
 *    olive.
 */
export function decodeCarStyle(carStyle: string): string {
  if (!carStyle) return '';
  let bytes: Uint8Array;
  try {
    const base64 = carStyle.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const binary = atob(padded);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch {
    return '';
  }
  if (bytes.length < 16 || bytes[0] !== 0) return '';
  const colors: string[] = [];
  for (let c = 0; c < 4; c++) {
    const o = 4 + c * 3;
    // Stored little-endian: byte o is blue, o+1 green, o+2 red.
    const r = bytes[o + 2];
    const g = bytes[o + 1];
    const b = bytes[o];
    colors.push(
      r.toString(16).padStart(2, '0') +
        g.toString(16).padStart(2, '0') +
        b.toString(16).padStart(2, '0')
    );
  }
  return colors.join('');
}

/** A car style broken out into everything the game draws from it. */
export interface CarSpec {
  /** Body paint pattern index, 0-15 (see PATTERN_FILES). */
  pattern: number;
  /** Rim design index. */
  rims: number;
  /** Exhaust design index. */
  exhaust: number;
  /** Body paint. Maps to the game's "Main" material. */
  primary: string;
  /** Pattern accent. Painted over the body by the pattern artwork. */
  secondary: string;
  /** Chassis metal. Maps to the game's "Metal" material. */
  frame: string;
  /** Wheel rim colour. Maps to the game's "Rim" material. */
  rimsColor: string;
}

/**
 * Decode a car style into its full specification.
 *
 * PolyTrack names these fields in its own `serializeBinary`: pattern, rims and
 * exhaust occupy bytes 1-3, then four colour triples follow for the Main,
 * secondary, Metal and Rim materials. Returning them together lets the car be
 * drawn with the player's actual paint scheme rather than an approximation.
 *
 * Returns null when the input cannot be decoded, so callers can fall back.
 */
export function decodeCarSpec(carStyle: string): CarSpec | null {
  if (!carStyle) return null;
  let bytes: Uint8Array;
  try {
    const base64 = carStyle.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const binary = atob(padded);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch {
    return null;
  }
  if (bytes.length < 16 || bytes[0] !== 0) return null;

  // Each colour is stored little-endian as [low, mid, high] = B, G, R.
  const colorAt = (o: number) =>
    `#${[bytes[o + 2], bytes[o + 1], bytes[o]]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')}`;

  return {
    pattern: bytes[1],
    rims: bytes[2],
    exhaust: bytes[3],
    primary: colorAt(4),
    secondary: colorAt(7),
    frame: colorAt(10),
    rimsColor: colorAt(13),
  };
}

/** Map a raw API entry onto the normalised shape used by the UI. */
export function normalizeEntry(raw: Record<string, unknown>): LeaderboardEntry {
  const nickname = typeof raw.nickname === 'string' ? raw.nickname : '';
  const carStyle = typeof raw.carStyle === 'string' ? raw.carStyle : '';
  return {
    ...raw,
    id: raw.id as number,
    userId: raw.userId as string,
    nickname,
    name: nickname,
    carStyle,
    carColors: decodeCarStyle(carStyle),
    frames: typeof raw.frames === 'number' ? raw.frames : 0,
    verifiedState: typeof raw.verifiedState === 'number' ? raw.verifiedState : undefined,
  } as LeaderboardEntry;
}

/**
 * Format a time in milliseconds as `mm:ss.mmm` (hours spill into minutes),
 * matching the in-game time format.
 */
export function formatTime(framesMs: number): string {
  const n = Math.floor(Math.abs(framesMs));
  const m = Math.floor(n / 60000);
  const s = Math.floor((n - 60000 * m) / 1000);
  const ms = n - 60000 * m - 1000 * s;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}


export interface TrackOfTheWeek {
  trackId: string;
  name: string;
  author: string;
  environment: number;
  endTime: string | null;
  thumbnailUrl?: string;
  coverUrl?: string;
}

/** Fetch the current Track of the Week; null if unavailable. */
export async function fetchTrackOfTheWeek(
  options: FetchRetryOptions = {}
): Promise<TrackOfTheWeek | null> {
  try {
    const response = await fetchWithRetry(buildTrackOfTheWeekUrl(), {}, options);
    if (!response.ok) return null;
    const raw = (await response.json()) as {
      current?: { trackId?: string; name?: string; author?: string; environment?: number; endTime?: string; thumbnailUrl?: string; coverUrl?: string } | null;
    };
    const c = raw.current;
    if (!c?.trackId) return null;
    return {
      trackId: c.trackId,
      name: c.name ?? 'Track of the Week',
      author: c.author ?? '',
      environment: c.environment ?? 0,
      endTime: c.endTime ?? null,
      thumbnailUrl: c.thumbnailUrl,
      coverUrl: c.coverUrl,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Fetch helpers
// ---------------------------------------------------------------------------

/** Options for the retrying fetch wrapper. */
export interface FetchRetryOptions {
  /** Abort signal; aborting cancels the request and stops retrying. */
  signal?: AbortSignal;
  /** Max attempts including the first (default 3). */
  attempts?: number;
  /** Base backoff in ms for exponential retry (default 300). */
  baseDelayMs?: number;
  /** Upper bound on any single backoff wait (default 8000 ms). */
  maxDelayMs?: number;
  /** Observability hook, called before each retry wait. */
  onRetry?: (info: { attempt: number; status: number; delayMs: number }) => void;
}

/** A non-OK HTTP response, carrying the status so callers can react. */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, label = 'Request') {
    super(`${label} failed: ${status}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

/** 429 (rate limited) and 5xx (transient server) are worth retrying. */
function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Milliseconds to wait, from a `Retry-After` header (seconds or HTTP date). */
function retryAfterMs(response: Response): number | null {
  const header = response.headers.get('Retry-After');
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return null;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * `fetch` with bounded retry on 429/5xx, honouring `Retry-After`.
 *
 * Returns the final `Response` (which may still be non-OK once attempts are
 * exhausted); the caller decides what a failure means. Network errors and
 * retryable statuses are retried with exponential backoff, capped at
 * `maxDelayMs`. An aborted signal is never retried — it rejects immediately.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  options: FetchRetryOptions = {}
): Promise<Response> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const baseDelayMs = options.baseDelayMs ?? 300;
  const maxDelayMs = options.maxDelayMs ?? 8000;
  const { signal } = options;

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    let response: Response | undefined;
    try {
      response = await fetch(url, { ...init, signal });
    } catch (err) {
      if (signal?.aborted) throw err; // abort is not a retryable failure
      lastError = err;
    }

    const retryable = response ? isRetryableStatus(response.status) : true;
    if (response && !retryable) return response;
    if (attempt >= attempts) {
      if (response) return response;
      throw lastError instanceof Error ? lastError : new Error('Request failed');
    }

    const delayMs = response
      ? Math.min(maxDelayMs, retryAfterMs(response) ?? baseDelayMs * 2 ** (attempt - 1))
      : Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
    options.onRetry?.({ attempt, status: response?.status ?? 0, delayMs });
    await sleep(delayMs, signal);
  }
  // Unreachable: the loop returns or throws on its final iteration.
  throw lastError instanceof Error ? lastError : new Error('Request failed');
}

/** Fetch a leaderboard page and normalise its entries. */
export async function fetchLeaderboard(
  params: LeaderboardParams,
  options: FetchRetryOptions = {}
): Promise<LeaderboardData> {
  const response = await fetchWithRetry(buildLeaderboardUrl(params), {}, options);
  if (!response.ok) {
    throw new HttpError(response.status, 'Leaderboard request');
  }
  const raw = (await response.json()) as {
    total: number;
    entries?: Record<string, unknown>[] | null;
    userEntry?: Record<string, unknown> | null;
  };
  return {
    total: raw.total ?? 0,
    entries: (raw.entries ?? []).map(normalizeEntry),
    userEntry: raw.userEntry ? normalizeEntry(raw.userEntry) : null,
  };
}

/** Fetch a user profile by token; returns null when the token is unknown. */
export async function fetchUser(userToken: string): Promise<UserBasicData | null> {
  const response = await fetch(buildUserUrl(userToken));
  if (!response.ok) {
    throw new Error(`User request failed: ${response.status}`);
  }
  const raw = (await response.json()) as Record<string, unknown> | null;
  if (!raw) return null;
  const nickname = typeof raw.nickname === 'string' ? raw.nickname : '';
  const carStyle = typeof raw.carStyle === 'string' ? raw.carStyle : '';
  return {
    nickname,
    name: nickname,
    countryCode: (raw.countryCode as string | null) ?? null,
    carStyle,
    carColors: decodeCarStyle(carStyle),
    isVerifier: typeof raw.isVerifier === 'boolean' ? raw.isVerifier : 'N/A',
    isVerifierRaw: typeof raw.isVerifier === 'boolean' ? raw.isVerifier : undefined,
  };
}

export interface UserEntryLight {
  position: number;
  frames: number;
  id: number;
}

/** Light-weight "does this user have an entry on this track" check. */
export async function fetchUserEntryLight(
  trackId: string,
  userTokenHash: string,
  options: FetchRetryOptions = {}
): Promise<UserEntryLight | null> {
  const response = await fetchWithRetry(
    buildLeaderboardUrl({ trackId, skip: 0, amount: 1, onlyVerified: false, userTokenHash }),
    {},
    options
  );
  if (!response.ok) throw new HttpError(response.status, 'User entry request');
  const raw = (await response.json()) as { userEntry?: { position?: number; frames?: number; id?: number } | null };
  const e = raw.userEntry;
  if (!e || typeof e.position !== 'number' || typeof e.frames !== 'number') return null;
  return { position: e.position, frames: e.frames, id: e.id ?? 0 };
}

/** World record (best verified time) for a track; null when none exists. */
export async function fetchWorldRecord(
  trackId: string,
  options: FetchRetryOptions = {}
): Promise<LeaderboardEntry | null> {
  const data = await fetchLeaderboard({ trackId, skip: 0, amount: 1, onlyVerified: true }, options);
  return data.entries[0] ?? null;
}

/** Run promise-producing tasks with bounded concurrency, preserving order. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}
