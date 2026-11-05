import { z } from "zod";
import { normalizeEmail } from "../../../core/auth";
import { env } from "../../env";
import { callProvider, OAuthError, type OAuthProfile, type Provider } from "../oauth";

// Facebook (12 · 11.4): Login do Facebook com `code` + PKCE, escopos `email` e `public_profile`. Os endereços levam a
// versão da Graph API.
//
// A versão fica numa constante só, porque a Meta aposenta uma versão cerca de dois anos depois do lançamento e muda a
// Graph API com frequência. **v26.0**, lançada em 29/07/2026, a mais nova com data no changelog em 05/11/2026
// (https://developers.facebook.com/docs/graph-api/changelog; a v27.0 já aparecia lá, sem data). Se o login do Facebook
// quebrar um dia, é aqui que se mexe: o resto do sistema continua funcionando.
export const FACEBOOK_GRAPH_VERSION = "v26.0";

const AUTHORIZE_URL = `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth`;
const TOKEN_URL = `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/oauth/access_token`;
const ME_URL = `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/me`;

const tokenResponse = z.object({ access_token: z.string().min(1) });
// `email` pode não vir (a pessoa não tem, ou não deixou), e o Facebook não garante que seja dela.
const me = z.object({
  id: z.string().min(1).max(255),
  name: z.string().optional(),
  email: z.string().optional(),
});

export function facebookProvider(doFetch: typeof fetch = fetch): Provider {
  return {
    id: "facebook",

    authorizeUrl({ state, challenge, redirectUri }) {
      const url = new URL(AUTHORIZE_URL);
      url.search = new URLSearchParams({
        client_id: env().AUTH_FACEBOOK_ID ?? "",
        redirect_uri: redirectUri,
        state,
        response_type: "code",
        scope: "email,public_profile",
        code_challenge: challenge,
        code_challenge_method: "S256",
      }).toString();
      return url.toString();
    },

    async exchange({ code, verifier, redirectUri }) {
      const url = new URL(TOKEN_URL);
      url.search = new URLSearchParams({
        client_id: env().AUTH_FACEBOOK_ID ?? "",
        client_secret: env().AUTH_FACEBOOK_SECRET ?? "",
        redirect_uri: redirectUri,
        code,
        code_verifier: verifier,
      }).toString();
      const { access_token } = await callProvider(
        url.toString(),
        { method: "GET", headers: { Accept: "application/json" } },
        tokenResponse,
        doFetch,
      );
      return access_token;
    },

    async profile(accessToken): Promise<OAuthProfile> {
      const url = new URL(ME_URL);
      url.searchParams.set("fields", "id,name,email");
      const info = await callProvider(
        url.toString(),
        {
          method: "GET",
          headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        },
        me,
        doFetch,
      );
      if (info.id === "") throw new OAuthError("no id");
      return {
        providerUserId: info.id,
        email: info.email ? normalizeEmail(info.email) : null,
        // O Facebook não garante que o e-mail é da pessoa (R26-1): nunca vale como verificado.
        emailVerified: false,
        name: (info.name ?? "").trim(),
      };
    },
  };
}
