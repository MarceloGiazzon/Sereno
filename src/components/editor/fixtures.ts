// Dados de exemplo para os testes do editor (só testes importam este arquivo).
import type { EditorTrack, EditorView } from "@/server/views/editor";

export const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";

export function makeTrack(n: number, over: Partial<EditorTrack> = {}): EditorTrack {
  const day = String(n).padStart(2, "0");
  return {
    id: `00000000-0000-4000-8000-0000000000${day}`,
    position: n,
    title: `Música ${n}`,
    artist: `Artista ${n}`,
    coverUrl: null,
    youtube: {
      id: `yt${day}aaaaaaa`.slice(0, 11),
      start: 0,
      music: false,
      url: `https://www.youtube.com/watch?v=yt${day}aaaaaaa`.slice(0, 43),
    },
    spotify: null,
    linkStatus: "ok",
    note: "",
    lyrics: null,
    translation: null,
    chords: null,
    releaseAt: `2026-12-${day}T11:00:00.000Z`,
    phase: "locked",
    editable: true,
    noteEditable: true,
    ...over,
    // Como no servidor, quem já foi liberada ou já tem o bilhete em revelação não se move.
    movable: over.movable ?? ((over.editable ?? true) && (over.noteEditable ?? true)),
  };
}

export function makeView(
  tracks: EditorTrack[] = [makeTrack(1), makeTrack(2), makeTrack(3)],
  playlist: Partial<EditorView["playlist"]> = {},
  replies: EditorView["replies"] = { total: 0, items: [] },
): EditorView {
  return {
    playlist: {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "rascunho-k7qx9m2p",
      status: "draft",
      title: "",
      description: null,
      creatorName: null,
      timezone: "America/Sao_Paulo",
      releaseTime: "08:00",
      startDate: "2026-12-01",
      calendarMode: "fixed",
      dayLengthSeconds: 86400,
      publicUrl: null,
      calendarEditable: true,
      listenerCount: 0,
      epilogue: "",
      epilogueReleaseAt: null,
      epilogueEditable: true,
      repliesEnabled: false,
      theme: "sereno",
      audience: "link",
      repliesBlocked: false,
      ...playlist,
    },
    tracks,
    replies,
    limits: { maxTracks: 60, maxNote: 600, maxEpilogue: 600 },
    allowShortDays: false,
    access: { via: "token", owned: false, canAttach: false },
    invites: { max: 200, items: [] },
  };
}
