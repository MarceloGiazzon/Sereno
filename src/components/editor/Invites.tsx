"use client";

import { useState } from "react";
import type { EditorInvite } from "@/server/views/editor";
import { MAX_INVITES, MAX_INVITES_PER_REQUEST } from "@/core/limits";
import { BusyButton } from "../shared/BusyButton";
import { CopyButton } from "../shared/CopyButton";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { errorMessage } from "./errors";
import {
  canReopen,
  canRevoke,
  generateIssue,
  hasLink,
  inviteStatusKind,
  parseCount,
  planBody,
  planGenerate,
  planSize,
  roomLeft,
  visibleInvites,
  type GenerateIssue,
} from "./invites";
import { SendToMe } from "./SendToMe";

type Confirm = { id: string; action: "revoke" | "reopen" };

/**
 * Os convites (M9, T129; 12 · 8.7), dentro de “Quem pode ouvir”: um campo de nomes (um por linha) e “Gerar convites”,
 * ou só uma quantidade sem nome; a lista, com o “para quem” editável, o estado (“Ainda não aberto”, “Aberto em… às…”,
 * “Aberto por <nome> em…”, “Revogado”) e **Copiar link**, **Enviar**, **Revogar** e **Reabrir** (os dois últimos pedem
 * confirmação aqui mesmo, sem `confirm()`). Mostra os 20 primeiros; o resto vem em “Mostrar todos”.
 */
export function Invites() {
  const { t, state, queue, api, format } = useEditor();
  const { items } = state.view.invites;
  const [names, setNames] = useState("");
  const [countText, setCountText] = useState("1");
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // O que está indo ao servidor: "generate" ou "<ação>:<id>". Uma coisa de cada vez.
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, action: () => ReturnType<typeof api.get>) {
    setBusy(key);
    setError(null);
    await queue.drain(); // a resposta do servidor substitui a view: o que estava indo entra antes
    const result = await queue.exec(action);
    setBusy(null);
    if (!result.ok) setError(errorMessage(result, t));
    return result.ok;
  }

  const plan = planGenerate(names, parseCount(countText));
  const issue = generateIssue(plan, items.length);
  const size = planSize(plan);
  const noNames = plan.kind === "count";
  const generateLabel = noNames
    ? size === 1
      ? t("editor.inviteGenerateNoNameOne")
      : t("editor.inviteGenerateNoNameMany", { n: size })
    : size === 1
      ? t("editor.inviteGenerateOne")
      : t("editor.inviteGenerateMany", { n: size });
  const issueText: Record<GenerateIssue, string> = {
    "too-many-names": t("editor.inviteTooManyNames", { max: MAX_INVITES_PER_REQUEST }),
    "bad-count": t("editor.inviteBadCount", { max: MAX_INVITES_PER_REQUEST }),
    "over-limit": t("editor.inviteOverLimit", {
      max: MAX_INVITES,
      left: roomLeft(items.length),
    }),
  };

  async function generate() {
    if (busy || issue) return;
    const ok = await run("generate", () => api.generateInvites(planBody(plan)));
    if (ok) setNames("");
  }

  const when = (iso: string) =>
    format ? { date: format.date(iso), time: format.time(iso) } : null;
  function statusText(item: EditorInvite): string {
    const kind = inviteStatusKind(item, format !== null);
    const at = item.claimedAt ? when(item.claimedAt) : null;
    switch (kind) {
      case "pending":
        return t("editor.inviteStatusPending");
      case "revoked":
        return t("editor.inviteStatusRevoked");
      case "opened-by":
        return t("editor.inviteStatusOpenedBy", {
          name: item.claimedBy?.kind === "account" ? item.claimedBy.displayName : "",
          date: at?.date ?? "",
        });
      case "opened-at":
        return t("editor.inviteStatusOpenedAt", { date: at?.date ?? "", time: at?.time ?? "" });
      default:
        return t("editor.inviteStatusOpened");
    }
  }

  const shown = visibleInvites(items, showAll);
  const copyLabels = {
    copy: t("editor.inviteCopy"),
    copied: t("open.copied"),
    failed: t("open.copyFailed"),
  };

  return (
    <div className="stack" style={stackGap(4)}>
      <h3 className="field__label">{t("editor.invitesTitle")}</h3>
      <div className="callout callout--warn" role="note">
        <span>{t("editor.inviteNotice")}</span>
      </div>

      <div className="stack" style={stackGap(3)}>
        <div className="field">
          <label className="field__label" htmlFor="invite-names">
            {t("editor.inviteNamesLabel")}
          </label>
          <textarea
            className="textarea"
            id="invite-names"
            rows={3}
            value={names}
            readOnly={busy === "generate"}
            aria-describedby="invite-names-hint"
            onChange={(event) => setNames(event.target.value)}
          />
          <p className="field__hint" id="invite-names-hint">
            {t("editor.inviteNamesHint")}
          </p>
        </div>
        {noNames ? (
          <div className="field">
            <label className="field__label" htmlFor="invite-count">
              {t("editor.inviteCountLabel")}
            </label>
            <input
              className="input"
              id="invite-count"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_INVITES_PER_REQUEST}
              value={countText}
              readOnly={busy === "generate"}
              onChange={(event) => setCountText(event.target.value)}
            />
          </div>
        ) : null}
        {issue ? (
          <p className="field-result" data-state="error" id="invite-issue">
            {issueText[issue]}
          </p>
        ) : null}
        <div>
          <BusyButton
            className="btn btn--primary"
            type="button"
            busy={busy === "generate"}
            busyLabel={t("editor.inviteGenerating")}
            disabled={issue !== null || (busy !== null && busy !== "generate")}
            aria-describedby={issue ? "invite-issue" : undefined}
            onClick={() => void generate()}
          >
            {generateLabel}
          </BusyButton>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="muted text-s">{t("editor.invitesNone")}</p>
      ) : (
        <ul className="stack" style={{ ...stackGap(3), listStyle: "none", padding: 0 }}>
          {shown.map((item) => {
            const name = item.label || t("editor.inviteNoName");
            const draft = drafts[item.id];
            const confirming = confirm?.id === item.id ? confirm.action : null;
            return (
              <li key={item.id} className="card card--quiet stack" style={stackGap(2)}>
                <input
                  className="input"
                  type="text"
                  maxLength={60}
                  value={draft ?? item.label}
                  placeholder={t("editor.inviteNoName")}
                  aria-label={t("editor.inviteLabelField")}
                  readOnly={busy !== null}
                  onChange={(event) => setDrafts({ ...drafts, [item.id]: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  onBlur={() => {
                    if (draft === undefined) return;
                    const next = draft.trim();
                    setDrafts(
                      Object.fromEntries(Object.entries(drafts).filter(([id]) => id !== item.id)),
                    );
                    if (next !== item.label)
                      void run(`label:${item.id}`, () => api.labelInvite(item.id, next));
                  }}
                />
                <p className="text-s muted">{statusText(item)}</p>

                {confirming ? (
                  <div className="stack" style={stackGap(2)} role="group" aria-label={name}>
                    <p className="text-s">
                      {confirming === "revoke"
                        ? t("editor.inviteRevokeConfirm", { name })
                        : t("editor.inviteReopenConfirm", { name })}
                    </p>
                    <div className="cluster">
                      <button
                        className="btn btn--sm"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => setConfirm(null)}
                      >
                        {t("editor.cancel")}
                      </button>
                      <BusyButton
                        className={`btn btn--sm ${confirming === "revoke" ? "btn--danger" : "btn--primary"}`}
                        type="button"
                        busy={busy === `${confirming}:${item.id}`}
                        busyLabel={
                          confirming === "revoke"
                            ? t("editor.inviteRevoking")
                            : t("editor.inviteReopening")
                        }
                        disabled={busy !== null && busy !== `${confirming}:${item.id}`}
                        onClick={() =>
                          void run(`${confirming}:${item.id}`, () =>
                            confirming === "revoke"
                              ? api.revokeInvite(item.id)
                              : api.reopenInvite(item.id),
                          ).then((ok) => {
                            if (ok) setConfirm(null);
                          })
                        }
                      >
                        {confirming === "revoke"
                          ? t("editor.inviteRevoke")
                          : t("editor.inviteReopen")}
                      </BusyButton>
                    </div>
                  </div>
                ) : (
                  <div
                    className="cluster"
                    role="group"
                    aria-label={t("editor.inviteActionsFor", { name })}
                  >
                    {hasLink(item) ? (
                      <>
                        <CopyButton text={item.url} labels={copyLabels} className="btn btn--sm" />
                        <SendToMe url={item.url} label={t("editor.inviteSend")} />
                      </>
                    ) : null}
                    {canReopen(item) ? (
                      <button
                        className="btn btn--sm"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => setConfirm({ id: item.id, action: "reopen" })}
                      >
                        {t("editor.inviteReopen")}
                      </button>
                    ) : null}
                    {canRevoke(item) ? (
                      <button
                        className="btn btn--danger btn--sm"
                        type="button"
                        disabled={busy !== null}
                        onClick={() => setConfirm({ id: item.id, action: "revoke" })}
                      >
                        {t("editor.inviteRevoke")}
                      </button>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {items.length > shown.length || (showAll && items.length > 20) ? (
        <div>
          <button className="btn btn--sm" type="button" onClick={() => setShowAll(!showAll)}>
            {showAll
              ? t("editor.invitesShowFewer")
              : t("editor.invitesShowAll", { n: items.length })}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
