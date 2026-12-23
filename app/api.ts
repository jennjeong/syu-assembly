export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}
export async function api<T = { ok: true }>(path: string, body?: object): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, body
      ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-syu': '1' }, body: JSON.stringify(body) }
      : { cache: 'no-store' })
  } catch { throw new ApiError('연결하지 못했습니다. 인터넷 상태를 확인하고 다시 시도해 주세요.', 0) }
  const data = await res.json().catch(() => null) as (T & { error?: string }) | null
  if (!res.ok || !data) throw new ApiError(data?.error || '잠시 후 다시 시도해 주세요.', res.status)
  return data
}
export const errorText = (e: unknown) => e instanceof Error ? e.message : '잠시 후 다시 시도해 주세요.'
