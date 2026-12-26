export default async function proxy(request: Request): Promise<Response> {
  const upstream = process.env.UOOZER_API_UPSTREAM?.replace(/\/+$/, '')

  if (!upstream) {
    return new Response('UOOZER_API_UPSTREAM is not configured', { status: 502 })
  }

  const url = new URL(request.url)

  const headers = new Headers(request.headers)
  headers.set('x-forwarded-host', url.hostname)

  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers,
    redirect: 'manual',
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body
    init.duplex = 'half'
  }

  return fetch(upstream + url.pathname + url.search, init)
}
