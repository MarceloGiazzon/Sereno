"use client";

import { useMemo, useSyncExternalStore } from "react";
import { ReceivedList, type ReceivedLabels } from "../invite/ReceivedList";
import { RECEIVED_KEY, parseReceived, type ReceivedEntry } from "../invite/receivedStore";
import { readStored, subscribeStored } from "../shared/browser";
import { stackGap } from "../shared/css";

export type HomeReceivedLabels = ReceivedLabels & { title: string; hint: string };

/** A marcação de “Recebidas neste aparelho”, separada do armazenamento para ser testada sem navegador. */
export function ReceivedSection({
  entries,
  labels,
}: {
  entries: readonly ReceivedEntry[];
  labels: HomeReceivedLabels;
}) {
  if (entries.length === 0) return null;
  const { title, hint, ...rowLabels } = labels;
  return (
    <section aria-labelledby="received-title">
      <div className="stack" style={stackGap(3)}>
        <h2 className="section-title" id="received-title">
          {title}
        </h2>
        <ReceivedList
          rows={entries.map((entry) => ({
            slug: entry.slug,
            title: entry.title,
            from: null,
            paused: false,
          }))}
          labels={rowLabels}
          showFrom={false}
        />
        <p className="field__hint">{hint}</p>
      </div>
    </section>
  );
}

/**
 * “Recebidas neste aparelho” (M9, T130), na página inicial de quem **não** entrou: os convites que este aparelho abriu
 * sem conta, do `localStorage["sereno-received"]`. No servidor (e sem armazenamento) fica vazia, e a hidratação
 * preenche; sem nenhum convite a seção some. Quem entrou os vê em `/conta`.
 */
export function Received({ labels }: { labels: HomeReceivedLabels }) {
  const raw = useSyncExternalStore(
    subscribeStored,
    () => readStored(RECEIVED_KEY),
    () => null,
  );
  const entries = useMemo(() => parseReceived(raw), [raw]);
  return <ReceivedSection entries={entries} labels={labels} />;
}
