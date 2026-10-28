"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "../icons/Icon";
import { isStorageAvailable, readStored, subscribeStored } from "../shared/browser";
import { heardKey, heardStatus } from "./open-state";

/**
 * O status de uma faixa já liberada na lista: ✓ se esta pessoa abriu a música neste aparelho,
 * "Não ouvida" se não. Vem do `localStorage`; no servidor fica vazio, e a hidratação preenche.
 */
export function HeardMarker({
  slug,
  position,
  labels,
}: {
  slug: string;
  position: number;
  labels: { heard: string; notHeard: string };
}) {
  const raw = useSyncExternalStore(
    subscribeStored,
    // Sem armazenamento não se sabe o que a pessoa ouviu: fica vazio, em vez de “Não ouvida”.
    () => (isStorageAvailable() ? (readStored(heardKey(slug)) ?? "") : null),
    () => null,
  );

  const status = heardStatus(raw, position);
  if (status === "unknown") return <span className="day__status"></span>;
  if (status === "heard") {
    return (
      <span className="day__status day__status--done">
        <Icon name="check" label={labels.heard} />
      </span>
    );
  }
  return <span className="day__status text-xs">{labels.notHeard}</span>;
}
