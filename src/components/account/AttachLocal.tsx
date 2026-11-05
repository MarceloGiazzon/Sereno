"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MINE_KEY, parseMine } from "../editor/myPlaylistsStore";
import { RECEIVED_KEY } from "../invite/receivedStore";
import {
  readStored,
  removeSession,
  subscribeStored,
  writeSession,
  readSession,
} from "../shared/browser";
import { BusyButton } from "../shared/BusyButton";
import { stackGap } from "../shared/css";
import { errorText } from "./auth-api";
import { FormMessage } from "./fields";
import type { AccountLabels } from "./labels";
import {
  CLAIMS_MARK,
  attachOutcome,
  claimsMark,
  claimsOutcome,
  claimsToSend,
  pendingEntries,
  tokenOf,
} from "./attach-local";
import { attachClaimTokens, attachLocalPlaylists } from "./me-api";

/**
 * “Trazer N playlists deste aparelho para a sua conta” (12 · 8.5): as que `sereno-mine` guarda só pelo link de edição e
 * a conta ainda não tem. O botão manda os links a `POST /api/me/playlists/attach`; só ganha dono quem ainda não tem,
 * e o link de edição de cada uma continua valendo. Some quando não há o que trazer. Quem já aparece na conta (pelo
 * `slug`) não é oferecido de novo.
 *
 * Os **convites** que o aparelho abriu sem conta (`sereno-received`) vão sozinhos, sem apertar nada, uma vez por sessão
 * (T130): `POST /api/me/claims` com os tokens. É o que cobre o cookie apagado e o `localStorage` não; com o cookie, o
 * convite já passou à conta quando a sessão nasceu. Se algum passou, a lista “Recebidas” é buscada de novo.
 */
export function AttachLocal({
  ownedSlugs,
  labels,
  onAttached,
  onSignedOut,
}: {
  ownedSlugs: readonly string[];
  labels: AccountLabels;
  /** Depois de trazer: a tela busca a lista da conta de novo. */
  onAttached: () => void;
  onSignedOut: () => void;
}) {
  const raw = useSyncExternalStore(
    subscribeStored,
    () => readStored(MINE_KEY),
    () => null,
  );
  const entries = useMemo(() => parseMine(raw), [raw]);
  // O que já foi mandado nesta visita: a lista do aparelho não muda, então sem isto o cartão voltaria.
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [claimsMessage, setClaimsMessage] = useState<string | null>(null);
  const t = labels.attachLocal;

  useEffect(() => {
    const tokens = claimsToSend(readStored(RECEIVED_KEY), readSession(CLAIMS_MARK));
    if (!tokens) return;
    // A marca vai antes do pedido: dois efeitos seguidos (o modo estrito do React em desenvolvimento) não mandam duas vezes.
    writeSession(CLAIMS_MARK, claimsMark(tokens));
    void attachClaimTokens(tokens).then((result) => {
      if (result.ok) {
        const attached = typeof result.data.attached === "number" ? result.data.attached : 0;
        const text = claimsOutcome(attached, labels.claimsAttached);
        if (text) setClaimsMessage(text);
        if (attached > 0) onAttached();
        return;
      }
      removeSession(CLAIMS_MARK); // sem rede ou com erro: tenta de novo na próxima visita
      if (result.status === 401) onSignedOut();
    });
    // Uma vez ao abrir a tela: o que muda depois (o botão, a lista) não manda os convites de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const candidates = useMemo(
    () => pendingEntries(entries, ownedSlugs, sent),
    [entries, ownedSlugs, sent],
  );

  async function attach() {
    if (busy || candidates.length === 0) return;
    setBusy(true);
    setMessage(null);
    const batch = candidates;
    const result = await attachLocalPlaylists(batch.map((e) => tokenOf(e.editUrl)));
    setBusy(false);
    if (!result.ok) {
      if (result.status === 401) return onSignedOut();
      setMessage({ kind: "error", text: errorText(result, labels.errors) });
      return;
    }
    setSent(new Set([...sent, ...batch.map((e) => e.editUrl)]));
    const attached = typeof result.data.attached === "number" ? result.data.attached : 0;
    setMessage({ kind: "ok", text: attachOutcome(batch.length, attached, t) });
    if (attached > 0) onAttached();
  }

  if (candidates.length === 0 && !message && !claimsMessage) return null;

  return (
    <div className="stack" style={stackGap(3)}>
      {candidates.length > 0 ? (
        <div className="card card--quiet stack" style={stackGap(3)}>
          <h3 className="section-title">
            {candidates.length === 1
              ? t.titleOne
              : t.titleMany.replace("{n}", String(candidates.length))}
          </h3>
          <p className="text-s muted">{t.body}</p>
          <div>
            <BusyButton
              className="btn"
              type="button"
              busy={busy}
              busyLabel={t.submitting}
              onClick={() => void attach()}
            >
              {t.submit}
            </BusyButton>
          </div>
        </div>
      ) : null}
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      {claimsMessage ? <FormMessage kind="ok">{claimsMessage}</FormMessage> : null}
    </div>
  );
}
