import { z } from "zod";
import { normalizeEmail } from "../../../core/auth";
import { env } from "../../env";
import { OAuthError, type OAuthProfile, type Provider, type ProviderId } from "../oauth";

// O provedor falso (12 · 11.5), só em dev e teste (`SERENO_FAKE_OAUTH=1`, ignorado em produção): Google e Facebook
// viram uma página local com um formulário. O "código" é o próprio perfil em base64url, então nenhum teste depende
// da internet nem de uma conta de verdade. O Facebook falso nunca garante o e-mail, como o de verdade.

const payload = z.object({
  sub: z.string().min(1).max(100),
  email: z.string().max(254).optional(),
  verified: z.boolean(),
  name: z.string().max(200),
});

/** O `code` do provedor falso: o perfil em base64url. Quem o monta é `/api/auth/fake/approve`. */
export function fakeCode(input: z.infer<typeof payload>): string {
  return Buffer.from(JSON.stringify(input), "utf8").toString("base64url");
}

export function fakeProvider(id: ProviderId): Provider {
  return {
    id,

    authorizeUrl({ state }) {
      const url = new URL(`${env().publicUrl}/api/auth/fake/authorize`);
      url.searchParams.set("provider", id);
      url.searchParams.set("state", state);
      return url.toString();
    },

    async exchange({ code }) {
      return code; // o "token" é o próprio código
    },

    async profile(accessToken): Promise<OAuthProfile> {
      let parsed: z.infer<typeof payload>;
      try {
        parsed = payload.parse(JSON.parse(Buffer.from(accessToken, "base64url").toString("utf8")));
      } catch {
        throw new OAuthError("fake: bad code");
      }
      const email = parsed.email ? normalizeEmail(parsed.email) : null;
      return {
        providerUserId: parsed.sub,
        email,
        emailVerified: id === "facebook" ? false : email !== null && parsed.verified,
        name: parsed.name.trim(),
      };
    },
  };
}
