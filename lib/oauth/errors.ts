/** RFC 6749 style error responses, with plain wording in the description. */

export type OAuthErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_scope"
  | "unauthorized_client"
  | "unsupported_grant_type"
  | "access_denied"
  | "server_error"
  | "authorization_pending"
  | "slow_down"
  | "expired_token";

export function oauthError(
  code: OAuthErrorCode,
  description: string,
  status = 400,
  headers: Record<string, string> = {},
) {
  return Response.json(
    { error: code, error_description: description },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        Pragma: "no-cache",
        ...headers,
      },
    },
  );
}

/** Errors on the proxy follow the OpenAI shape, so existing SDKs read them. */
export function proxyError(
  message: string,
  type: string,
  status: number,
  headers: Record<string, string> = {},
  code?: string,
) {
  return Response.json(
    { error: { message, type, code: code ?? null, param: null } },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}
