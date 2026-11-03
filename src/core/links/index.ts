export {
  MAX_START_SECONDS,
  parseMusicLink,
  parseStartTime,
  spotifyUrl,
  youtubeUrl,
  type ParsedLink,
} from "./parse";
export {
  guessFromYouTube,
  parseSpotifyOgDescription,
  readMetaTags,
  type GuessedMeta,
} from "./metadata";
export {
  appleDevice,
  detectOS,
  isInAppBrowser,
  openTargets,
  type ClientOS,
  type OpenTarget,
  type OpenTargets,
  type TrackLinks,
} from "./targets";
