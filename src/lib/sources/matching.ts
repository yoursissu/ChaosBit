/**
 * Strict cross-source matching. A candidate must look like the same song:
 * same title words, same artist when known, close length, and no extra
 * version tag (remix, live, karaoke…) that the track itself does not have.
 * A weak match is rejected, never played under the right title.
 */

export interface MatchCandidate {
  title: string;
  uploader?: string;
  duration?: number;
}

export interface MatchResult {
  score: number;
  reasons: string[];
  /** Set when the candidate must not be played. */
  reject: string | null;
}

const VERSION_TAGS: { tag: string; words: RegExp }[] = [
  { tag: "remix", words: /\b(remix|re-?mix|mashup|bootleg|flip)\b/i },
  { tag: "live", words: /\b(live|concert|session)\b/i },
  { tag: "cover", words: /\b(cover|tribute)\b/i },
  { tag: "karaoke", words: /\b(karaoke|instrumental|backing track)\b/i },
  { tag: "sped up", words: /\b(sped ?up|speed ?up)\b/i },
  { tag: "slowed", words: /\b(slowed|reverb)\b/i },
  { tag: "nightcore", words: /\b(nightcore)\b/i },
  { tag: "8D", words: /\b8d\b/i },
  { tag: "acoustic", words: /\b(acoustic|unplugged)\b/i },
];

/** Bracket groups that never change the song identity. */
const NOISE_WORDS =
  /official|video|audio|lyric|lyrics|visuali[sz]er|music video|\bmv\b|\bm\/v\b|hd|hq|4k|8k|remaster(ed)?|color coded|explicit|clean|full song/i;

const FEAT = /\b(feat\.?|ft\.?|featuring)\b/gi;

function stripDiacritics(text: string): string {
  try {
    return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  } catch {
    return text;
  }
}

/** Drop "(Official Video)", "[Lyrics]", feat. guests and punctuation. */
export function normalizeTitle(raw: string): string {
  let text = stripDiacritics(raw || "");
  text = text.replace(/[\(\[\{]([^\)\]\}]*)[\)\]\}]/g, (whole, inner: string) =>
    NOISE_WORDS.test(inner) ? " " : whole
  );
  text = text.replace(FEAT, " ");
  text = text.toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ");
  return text.replace(/\s+/g, " ").trim();
}

export function normalizeArtist(raw: string): string {
  let text = stripDiacritics(raw || "");
  text = text.replace(FEAT, " ");
  text = text.toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ");
  return text.replace(/\s+/g, " ").trim();
}

function tokens(text: string): string[] {
  return text.split(" ").filter((w) => w.length > 1);
}

function sameWordSet(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sa = new Set(a);
  const sb = new Set(b);
  let shared = 0;
  for (const w of sa) if (sb.has(w)) shared++;
  return shared / Math.max(sa.size, sb.size);
}

/** Version tags that a title carries, e.g. "(Remix)", "Sped Up". */
export function versionTags(raw: string): string[] {
  const text = raw || "";
  const tags: string[] = [];
  for (const { tag, words } of VERSION_TAGS) {
    if (words.test(text)) tags.push(tag);
  }
  return tags;
}

/**
 * Score one candidate 0–100 against the wanted track.
 * Strong title + artist + duration is 100. A missing artist is allowed; a
 * wrong one is not a hard reject because Piped reports the channel name.
 */
export function scoreMatch(
  track: { title: string; artist: string; duration?: number },
  candidate: MatchCandidate
): MatchResult {
  const reasons: string[] = [];
  const wantedTitle = normalizeTitle(track.title);
  const gotTitle = normalizeTitle(candidate.title || "");
  const wantedTokens = tokens(wantedTitle);
  const gotTokens = tokens(gotTitle);

  if (!gotTitle) {
    return { score: 0, reasons: ["empty title"], reject: "blank title" };
  }

  let titleScore = 0;
  if (gotTitle === wantedTitle) {
    titleScore = 60;
    reasons.push("title exact");
  } else if (gotTitle.includes(wantedTitle) || wantedTitle.includes(gotTitle)) {
    titleScore = 45;
    reasons.push("title contains");
  } else {
    const overlap = sameWordSet(wantedTokens, gotTokens);
    titleScore = Math.round(overlap * 45);
    reasons.push(`title ${Math.round(overlap * 100)}% words`);
  }

  const wantedArtist = normalizeArtist(track.artist);
  const gotArtist = normalizeArtist(`${candidate.uploader ?? ""} ${candidate.title ?? ""}`);
  const artistTokens = tokens(wantedArtist).filter((w) => w.length > 2);
  let artistScore = 0;
  if (!artistTokens.length) {
    artistScore = 10;
    reasons.push("artist unknown");
  } else if (artistTokens.some((w) => gotArtist.includes(w))) {
    artistScore = 25;
    reasons.push("artist match");
  } else {
    reasons.push("artist absent");
  }

  let durationScore = 0;
  const wanted = Number(track.duration ?? 0);
  const got = Number(candidate.duration ?? 0);
  if (wanted >= 60 && got > 0) {
    if (got < 60) {
      return {
        score: 0,
        reasons: [...reasons, `too short (${got}s)`],
        reject: `candidate is ${got}s, not a full song`,
      };
    }
    const diff = Math.abs(got - wanted);
    if (diff <= 4) {
      durationScore = 15;
      reasons.push("length exact");
    } else if (diff <= 15) {
      durationScore = 8;
      reasons.push(`length within ${diff}s`);
    } else if (diff > Math.max(15, wanted * 0.2)) {
      return {
        score: 0,
        reasons: [...reasons, `length off by ${diff}s`],
        reject: `length off by ${diff}s`,
      };
    }
  } else if (got > 0) {
    durationScore = 8;
  }

  const trackTags = versionTags(track.title);
  const UPLOADER_ONLY = new Set(["cover", "karaoke", "nightcore", "8D", "sped up", "slowed"]);
  const uploaderTags = versionTags(candidate.uploader || "").filter((t) => UPLOADER_ONLY.has(t));
  const candidateTags = [...new Set([...versionTags(candidate.title || ""), ...uploaderTags])].filter(
    (t) => !trackTags.includes(t)
  );
  if (candidateTags.length) {
    const hard = candidateTags.some((t) => t !== "acoustic");
    reasons.push(`extra version: ${candidateTags.join(", ")}`);
    if (hard) {
      return {
        score: 0,
        reasons,
        reject: `different version (${candidateTags.join(", ")})`,
      };
    }
  }

  const score = Math.max(0, Math.min(100, titleScore + artistScore + durationScore));
  const weak = titleScore < 20 || score < 40;
  return {
    score,
    reasons,
    reject: weak ? "weak match" : null,
  };
}
