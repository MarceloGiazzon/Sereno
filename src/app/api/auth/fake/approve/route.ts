import { z } from "zod";
import { fakeCode } from "@/server/auth/providers/fake";
import { env } from "@/server/env";
import { handle, notFound, validation } from "@/server/http/errors";
import { NO_STORE } from "@/server/http/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const query = z.object({
  provider: z.enum(["google", "facebook"]),
  state: z.string().min(1).max(200),
  sub: z.string().min(1).max(100),
  email: z.string().max(254).optional(),
  name: z.string().max(200).optional(),
  verified: z.string().optional(),
});

/**
 * O “aprovar” do provedor falso: monta o `code` com o perfil digitado e volta ao `callback` **da própria instância**.
 * Não aceita um `redirect_uri` do pedido (seria um redirecionamento aberto); o destino é sempre `/api/auth/<provedor>/callback`.
 */
export const GET = handle(async (request: Request) => {
  if (!env().fakeOauth) throw notFound();
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) throw validation("error.invalid");
  const { provider, state, sub, email, name, verified } = parsed.data;

  const code = fakeCode({
    sub,
    verified: verified === "on",
    name: name ?? "",
    ...(email ? { email } : {}),
  });
  const location = `/api/auth/${provider}/callback?code=${code}&state=${encodeURIComponent(state)}`;
  return new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": NO_STORE },
  });
});
