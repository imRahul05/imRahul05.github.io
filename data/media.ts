/**
 * Large media hosted outside the site build. Files live on orphan `media/*`
 * branches and are served by jsDelivr pinned to immutable commits, so they
 * never end up in `dist/` and cache for a year.
 */

const SHORTLIST_MEDIA_BASE =
  "https://cdn.jsdelivr.net/gh/imRahul05/imRahul05.github.io@781c54b33516b3cb72a454198e13914f4bd3bd54";

const VELA_MEDIA_BASE =
  "https://cdn.jsdelivr.net/gh/imRahul05/imRahul05.github.io@011b5186f3b81b8954c2e20b4b5f0297f446ef51";

const LOCALDROP_MEDIA_BASE =
  "https://cdn.jsdelivr.net/gh/imRahul05/imRahul05.github.io@ddab952d5b9e76750bdea2a41d8c2d5ab083a7ef";

export interface SiteVideo {
  /** Direct MP4 (H.264 + AAC) */
  src: string;
  /** First frame, shown before playback */
  poster: string;
  title: string;
  /** Short text alternative for screen readers and text-only outputs */
  description: string;
  durationSeconds: number;
  width: number;
  height: number;
}

export const SHORTLIST_LAUNCH_VIDEO: SiteVideo = {
  src: `${SHORTLIST_MEDIA_BASE}/shortlist-launch.mp4`,
  poster: `${SHORTLIST_MEDIA_BASE}/shortlist-launch-thumbnail.png`,
  title: "Shortlist launch",
  description:
    "Shortlist launch video, 29 seconds, with music. The Shortlist Chrome extension on an example job page: the match score card shows 69%, the user confirms a skill with “I have this” and the score rises to 78%, the Resume Studio highlights the job's skills, Autofill fills an application form, then “Your resume never leaves your browser” and the Shortlist logo with shortliistt.vercel.app.",
  durationSeconds: 29.5,
  width: 1080,
  height: 1080,
};

export const VELA_LAUNCH_VIDEO: SiteVideo = {
  src: `${VELA_MEDIA_BASE}/vela-launch.mp4`,
  poster: `${VELA_MEDIA_BASE}/vela-launch-thumbnail.png`,
  title: "Vela launch",
  description:
    "Vela launch video, 25 seconds, with music. Opens on the MacBook notch showing Claude Code, Antigravity, and Codex with “Your MacBook notch does nothing. ⌃⌥Space — Until Vela.”, then walks through the Multi-Agent Hub with one-keystroke approvals and live Git PRs, the On-Device Meeting Transcriber & Diarization saving summaries to Apple Notes, the Mac & Dev Cleaner Finviz-style Storage Heatmap, and 8 opt-in modular plugins including Smart Clipboard with Vision OCR, AES-256-GCM Phone Companion, and Local Dev Ports, ending on the Vela logo.",
  durationSeconds: 25,
  width: 1920,
  height: 1080,
};

export const LOCALDROP_LAUNCH_VIDEO: SiteVideo = {
  src: `${LOCALDROP_MEDIA_BASE}/localdrop-launch.mp4`,
  poster: `${LOCALDROP_MEDIA_BASE}/localdrop-launch-thumbnail.png`,
  title: "LocalDrop launch",
  description:
    "LocalDrop launch video, 43 seconds, with voiceover and ambient audio. Introduces private, zero-tracking P2P file sharing across laptop, iPhone, Android, and tablet: walks through same Wi-Fi auto-discovery on a live spatial radar, staging files and folders with Swarm mode and multi-GB OPFS streaming, 6-digit cross-network pairing keys with blurred tap-to-reveal previews and AES-256-GCM + DTLS encryption, plus Light and Dark mode, instant text sharing, and the Packet Catch mini-game.",
  durationSeconds: 43,
  width: 1920,
  height: 1080,
};

/** Videos a blog post can embed with an empty ```video:<name>``` fence. */
export const BLOG_VIDEOS: Record<string, SiteVideo> = {
  "shortlist-launch": SHORTLIST_LAUNCH_VIDEO,
  "vela-launch": VELA_LAUNCH_VIDEO,
  "localdrop-launch": LOCALDROP_LAUNCH_VIDEO,
};
