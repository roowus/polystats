import { describe, expect, it } from 'vitest';
import {
  BASE_DELAY_MS,
  MAX_DELAY_MS,
  MAX_RETRIES,
  retryDelay,
  shouldRetry,
} from './retry';
import { ApiError, getRetryAfterMs, isAbortError, parseRetryAfter } from './http';

const abortError = () => {
  const err = new Error('aborted');
  err.name = 'AbortError';
  return err;
};

describe('shouldRetry', () => {
  it('never retries an abort', () => {
    for (let i = 0; i < 5; i++) expect(shouldRetry(i, abortError())).toBe(false);
    expect(shouldRetry(0, new DOMException('aborted', 'AbortError'))).toBe(false);
  });

  it('never retries a 4xx (except 429)', () => {
    for (const status of [400, 401, 403, 404, 422]) {
      expect(shouldRetry(0, new ApiError(status))).toBe(false);
    }
  });

  it('retries 429 a bounded number of times', () => {
    const err = new ApiError(429);
    expect(shouldRetry(0, err)).toBe(true);
    expect(shouldRetry(MAX_RETRIES - 1, err)).toBe(true);
    expect(shouldRetry(MAX_RETRIES, err)).toBe(false);
  });

  it('retries 5xx a bounded number of times', () => {
    const err = new ApiError(503);
    expect(shouldRetry(0, err)).toBe(true);
    expect(shouldRetry(MAX_RETRIES, err)).toBe(false);
  });

  it('retries a network error (no status) a bounded number of times', () => {
    const err = new Error('network down');
    expect(shouldRetry(0, err)).toBe(true);
    expect(shouldRetry(MAX_RETRIES, err)).toBe(false);
  });
});

describe('retryDelay', () => {
  it('backs off exponentially without a Retry-After hint', () => {
    expect(retryDelay(0, new ApiError(503))).toBe(BASE_DELAY_MS);
    expect(retryDelay(1, new ApiError(503))).toBe(BASE_DELAY_MS * 2);
    expect(retryDelay(2, new ApiError(503))).toBe(BASE_DELAY_MS * 4);
  });

  it('caps the exponential backoff', () => {
    expect(retryDelay(20, new ApiError(503))).toBe(MAX_DELAY_MS);
  });

  it('honours a Retry-After hint carried on the error', () => {
    const err = new ApiError(429, 'Request', 12_000);
    expect(retryDelay(0, err)).toBe(MAX_DELAY_MS); // capped
    expect(retryDelay(0, new ApiError(429, 'Request', 2_000))).toBe(2_000);
  });
});

describe('http helpers', () => {
  it('parseRetryAfter reads seconds and HTTP dates', () => {
    expect(parseRetryAfter('3')).toBe(3000);
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('not-a-number')).toBeNull();
    const future = new Date(Date.now() + 5_000).toUTCString();
    const parsed = parseRetryAfter(future);
    expect(parsed).not.toBeNull();
    expect(parsed!).toBeGreaterThan(0);
    expect(parsed!).toBeLessThanOrEqual(5_000);
  });

  it('getRetryAfterMs reads the hint off an ApiError', () => {
    expect(getRetryAfterMs(new ApiError(429, 'Request', 1_500))).toBe(1_500);
    expect(getRetryAfterMs(new Error('nope'))).toBeNull();
  });

  it('isAbortError recognises an AbortError by name', () => {
    expect(isAbortError(abortError())).toBe(true);
    expect(isAbortError(new Error('boom'))).toBe(false);
  });
});
