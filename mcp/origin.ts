/** Keep generated links and same-origin checks aligned with the incoming host.
 * Next.js may reconstruct request.url with localhost for a 127.0.0.1 request.
 */
export function requestOrigin(request: Request) {
  const url = new URL(request.url);
  // HTTPS terminates at the deployment proxy; Next may see its internal HTTP URL.
  const forwardedProtocol = request.headers.get('x-forwarded-proto');
  if (forwardedProtocol === 'https' || forwardedProtocol === 'http') url.protocol = forwardedProtocol + ':';
  const host = request.headers.get('host');
  if (host && /^[a-z\d.\-\[\]:]+$/i.test(host)) {
    try { return new URL(`${url.protocol}//${host}`).origin; }
    catch { /* Fall back to the request URL if the Host header is invalid. */ }
  }
  return url.origin;
}
