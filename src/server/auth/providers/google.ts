import { z } from "zod";
import { normalizeEmail } from "../../../core/auth";
import { env } from "../../env";
import { callProvider, OAuthError, type OAuthProfile, type Provider } from "../oauth";

// Google (12 · 11.4): OpenID Connect com `code` + PKCE. Escopos só `openid email profile`, que não pedem
// verificação do app. Os endereços são os do Google; o que a instância configura são o ID e a chave.

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

const tokenResponse = z.object({ access_token: z.string().min(1) });

// `email_verified` é um booleano; algumas respostas o mandam como texto.
const flag = z.union([
  z.boolean(),
  z.enum(["true", "false"]).transform((value) => value === "true"),
]);
const userinfo = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().optional(),
  email_verified: flag.optional(),
  name: z.string().optional(),
});

export function googleProvider(doFetch: typeof fetch = fetch): Provider {
  return {
    id: "google",

    authorizeUrl({ state, challenge, redirectUri }) {
      const url = new URL(AUTHORIZE_URL);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: env().AUTH_GOOGLE_ID ?? "",
        redirect_uri: redirectUri,
        scope: "openid email profile",
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
        prompt: "select_account",
      }).toString();
      return url.toString();
    },

    async exchange({ code, verifier, redirectUri }) {
      const body = new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: env().AUTH_GOOGLE_ID ?? "",
        client_secret: env().AUTH_GOOGLE_SECRET ?? "",
        redirect_uri: redirectUri,
        code_verifier: verifier,
      });
      const { access_token } = await callProvider(
        TOKEN_URL,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
          },
          body: body.toString(),
        },
        tokenResponse,
        doFetch,
      );
      return access_token;
    },

    async profile(accessToken): Promise<OAuthProfile> {
      const info = await callProvider(
        USERINFO_URL,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        },
        userinfo,
        doFetch,
      );
      const email = info.email ? normalizeEmail(info.email) : null;
      if (info.sub === "") throw new OAuthError("no sub");
      return {
        providerUserId: info.sub,
        email,
        // Sem e-mail utilizável, ou sem a garantia do Google, não vale como verificado.
        emailVerified: email !== null && info.email_verified === true,
        name: (info.name ?? "").trim(),
      };
    },
  };
}
