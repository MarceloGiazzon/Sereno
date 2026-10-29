import { handle } from "@/server/http/errors";
import { json } from "@/server/http/respond";
import { getVapidKeys } from "@/server/services/push";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A chave pública do VAPID, que o navegador usa para assinar. Gera o par na primeira chamada. */
export const GET = handle(async () => {
  const { publicKey } = await getVapidKeys();
  return json({ publicKey });
});
