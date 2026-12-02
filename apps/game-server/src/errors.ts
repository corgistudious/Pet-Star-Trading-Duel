export class ApiError extends Error {
  constructor(public status: number, public code: string, public extra?: Record<string, unknown>) { super(code); }
}
export const bad = (code: string, extra?: Record<string, unknown>) => new ApiError(400, code, extra);
export const conflict = (code: string, extra?: Record<string, unknown>) => new ApiError(409, code, extra);
export const notFound = (code = 'not_found') => new ApiError(404, code);
export const forbidden = (code = 'forbidden') => new ApiError(403, code);
export const unauthorized = (code = 'unauthorized') => new ApiError(401, code);
export const tooMany = (code = 'rate_limited', retryAfter = 1) => new ApiError(429, code, { retryAfter });
