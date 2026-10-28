"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { detectOS, openTargets, type OpenTarget, type TrackLinks } from "@/core/links";
import { Icon, type IconName } from "../icons/Icon";
import { readStored, subscribeNever, subscribeStored, writeStored } from "../shared/browser";
import { CopyButton } from "../shared/CopyButton";
import { stackGap } from "../shared/css";
import {
  arrangeButtons,
  BRAVE_TIP_KEY,
  heardKey,
  OPEN_PREF_KEY,
  openedWrites,
  type OpenLabels,
} from "./open-state";

const ICONS = {
  "youtube-app": "play",
  "youtube-browser": "globe",
  "spotify-app": "arrow",
  brave: "arrow",
} as const satisfies Record<OpenTarget["kind"], IconName>;

const readOS = () => detectOS(navigator.userAgent, navigator.maxTouchPoints, navigator.platform);
// O Brave se anuncia por `navigator.brave.isBrave` (uma função); só a existência importa aqui.
const readBrave = () =>
  typeof (navigator as { brave?: { isBrave?: unknown } }).brave?.isBrave === "function";

/**
 * Os botões para tocar a música fora do Sereno. O HTML do servidor traz os destinos de
 * computador (links `https` simples, que funcionam até sem JavaScript); depois da hidratação o
 * destino passa a ser o do aparelho (app do YouTube por *intent* no Android, `youtube://` no
 * iPhone). A pessoa volta a encontrar primeiro o botão que usou da última vez.
 */
export function OpenButtons({
  slug,
  position,
  links,
  labels,
}: {
  slug: string;
  position: number;
  links: TrackLinks;
  labels: OpenLabels;
}) {
  // `useSyncExternalStore` em vez de `useEffect` + estado: no servidor e na hidratação vale o
  // valor do servidor, e o do aparelho entra logo depois, sem diferença de hidratação.
  const os = useSyncExternalStore(subscribeNever, readOS, () => "desktop" as const);
  const inBrave = useSyncExternalStore(subscribeNever, readBrave, () => false);
  // A escolha guardada vale como estava ao abrir a página: reordenar os botões no clique
  // recriaria o link tocado (um botão de “Outras opções” muda de pai) no meio do toque, e o foco
  // do teclado se perderia. A ordem nova aparece na visita seguinte.
  const atLoad = useRef<{ value: string | null } | null>(null);
  const preferred = useSyncExternalStore(
    subscribeNever,
    () => {
      atLoad.current ??= { value: readStored(OPEN_PREF_KEY) };
      return atLoad.current.value;
    },
    () => null,
  );
  const tipSeen = useSyncExternalStore(
    subscribeStored,
    () => readStored(BRAVE_TIP_KEY) !== null,
    () => true,
  );
  const [playing, setPlaying] = useState(false);

  if (!links.youtube && !links.spotify) return null;

  const { buttons, copyUrl } = openTargets(links, os, { inBrave });
  const { main, more } = arrangeButtons(buttons, preferred);

  function opened(button: OpenTarget) {
    const heardRaw = readStored(heardKey(slug));
    for (const [key, value] of openedWrites({
      kind: button.kind,
      slug,
      position,
      heardRaw,
      inBrave,
    })) {
      writeStored(key, value);
    }
    setPlaying(true);
  }

  // Sem `preventDefault` e sem `target="_blank"`: o navegador segue o link, e os *intents* e os
  // links universais dependem disso.
  const link = (button: OpenTarget, className: string) => (
    <a
      key={button.kind}
      className={className}
      href={button.href}
      rel="noopener noreferrer"
      data-open={button.kind}
      onClick={() => opened(button)}
    >
      <Icon name={ICONS[button.kind]} />
      {labels.buttons[button.labelKey] ?? button.labelKey}
    </a>
  );

  return (
    <>
      {/* Uma região que alterna `hidden` costuma não ser anunciada: o anúncio vai numa região
          sempre presente, e o aviso visível não repete o texto para os leitores de tela. */}
      <div className="banner" hidden={!playing} aria-hidden="true">
        <span className="banner__pulse"></span>
        <span>{labels.playing}</span>
      </div>
      <p className="visually-hidden" role="status">
        {playing ? labels.playing : ""}
      </p>

      <div className="stack" style={stackGap(2)}>
        {main.map((button, i) =>
          link(button, i === 0 ? "btn btn--primary btn--block" : "btn btn--block"),
        )}

        <details className="disclosure">
          <summary>
            {labels.more} <Icon name="chevron" />
          </summary>
          <div className="disclosure__body stack" style={stackGap(2)}>
            {more.map((button) => link(button, "btn btn--block"))}
            <CopyButton
              text={copyUrl}
              labels={{ copy: labels.copy, copied: labels.copied, failed: labels.copyFailed }}
            />
          </div>
        </details>

        {inBrave && !tipSeen ? (
          <div className="callout" role="note">
            <Icon name="info" />
            <span>{labels.braveTip}</span>
          </div>
        ) : null}

        <p className="text-xs subtle center">{labels.lockScreenHint}</p>
      </div>
    </>
  );
}
