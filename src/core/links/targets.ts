import { spotifyUrl, youtubeUrl } from "./parse";

export type ClientOS = "android" | "ios" | "desktop";

export interface TrackLinks {
  youtube?: { id: string; start: number; music: boolean };
  spotify?: { id: string };
}

export interface OpenTarget {
  kind: "youtube-app" | "youtube-browser" | "brave" | "spotify-app";
  href: string;
  /** Rótulo i18n. */
  labelKey: string;
  primary: boolean;
}

export interface OpenTargets {
  buttons: OpenTarget[]; // na ordem de exibição; os `primary` são, em ordem, os candidatos ao botão de destaque (a tela mostra só o primeiro)
  copyUrl: string; // sempre presente
}

function androidIntent(httpsUrl: string, pkg: string, fallback?: string): string {
  const u = new URL(httpsUrl);
  return (
    `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=${pkg};` +
    (fallback ? `S.browser_fallback_url=${encodeURIComponent(fallback)};` : "") +
    "end"
  );
}

// Os destinos são HIPÓTESES até o spike da T00 (11-spike-links.md) ser preenchido.
export function openTargets(
  links: TrackLinks,
  os: ClientOS,
  opts: { inBrave: boolean },
): OpenTargets {
  if (!links.youtube && !links.spotify)
    throw new Error("a faixa não tem link do YouTube nem do Spotify");
  const buttons: OpenTarget[] = [];

  if (links.youtube) {
    const { id, start, music } = links.youtube;
    const web = youtubeUrl(id, start, music);
    const pkg = music ? "com.google.android.apps.youtube.music" : "com.google.android.youtube";
    const appHref =
      os === "android"
        ? androidIntent(web, pkg, web)
        : os === "ios" && !music
          ? web.replace("https://", "youtube://")
          : web;
    buttons.push({
      kind: "youtube-app",
      href: appHref,
      labelKey: music ? "open.ytMusicApp" : "open.youtubeApp",
      primary: true,
    });
    buttons.push({
      kind: "youtube-browser",
      href: youtubeUrl(id, start, false),
      labelKey: "open.browser",
      primary: true,
    });
    if (!opts.inBrave && os === "android") {
      buttons.push({
        kind: "brave",
        href: androidIntent(
          youtubeUrl(id, start, false),
          "com.brave.browser",
          "https://play.google.com/store/apps/details?id=com.brave.browser",
        ),
        labelKey: "open.brave",
        primary: false,
      });
    }
  }

  if (links.spotify) {
    buttons.push({
      kind: "spotify-app",
      href: spotifyUrl(links.spotify.id),
      labelKey: "open.spotifyApp",
      primary: !links.youtube, // principal só se não houver YouTube
    });
  }

  const copyUrl = links.youtube
    ? youtubeUrl(links.youtube.id, links.youtube.start, false)
    : spotifyUrl(links.spotify!.id);

  return { buttons, copyUrl };
}

export function detectOS(userAgent: string, maxTouchPoints = 0, platform = ""): ClientOS {
  if (/android/i.test(userAgent)) return "android";
  if (/iPad|iPhone|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) {
    return "ios";
  }
  return "desktop";
}

/**
 * Qual aparelho da Apple é, ou `null`. O iPad se apresenta como Mac desde o iPadOS 13 (`MacIntel` com
 * toque). Serve só para o texto ("no iPhone", "no iPad"): `detectOS` continua tratando os dois como
 * `ios`, que é o que importa para abrir os apps e para os avisos.
 */
export function appleDevice(
  userAgent: string,
  maxTouchPoints = 0,
  platform = "",
): "iphone" | "ipad" | null {
  if (/android/i.test(userAgent)) return null;
  if (/iPad/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) return "ipad";
  return /iPhone|iPod/.test(userAgent) ? "iphone" : null;
}

export function isInAppBrowser(userAgent: string): boolean {
  return /Instagram|FBAN|FBAV|Line\/|TikTok|Snapchat/i.test(userAgent);
}
