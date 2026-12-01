import { useCallback, useSyncExternalStore } from "react";

const API_BASE = "https://api.github.com/repos";
const CACHE_PREFIX = "gh-release-v1:";
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour, matching rhl-ai's revalidate window
const TIMEOUT_MS = 4000;

export interface ProjectReleaseConfig {
  /** GitHub `owner/repo`, e.g. `"imRahul05/vela"` */
  repo: string;
  /** Preferred release asset filename, e.g. `"Vela.dmg"` or `"shortlist-extension.zip"` */
  assetName: string;
  /** Short asset type label shown in UI, e.g. `"DMG"` or `"ZIP"` */
  assetLabel: string;
  /** Fallback file extension if `assetName` is renamed in a future release */
  assetExtension?: string;
  /** Last known-good semver version (without leading `v`) */
  fallbackVersion: string;
  /** Last known-good asset size in bytes */
  fallbackBytes: number;
}

export interface ProjectReleaseInfo {
  version: string;
  bytes: number;
  size: string;
  assetLabel: string;
  releaseUrl: string;
  downloadUrl: string;
  source: "github-api" | "fallback";
}

interface GithubReleaseAsset {
  name?: string;
  size?: number;
  browser_download_url?: string;
}

interface GithubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  assets?: GithubReleaseAsset[];
}

interface CachedReleaseEntry {
  fetchedAt: number;
  info: ProjectReleaseInfo;
}

interface StoreEntry {
  snapshot: ProjectReleaseInfo;
  fetchedAt: number;
  inFlight: Promise<void> | null;
  listeners: Set<() => void>;
}

const releaseStore = new Map<string, StoreEntry>();

/** Decimal MB with one decimal, matching Finder, browsers, and rhl-ai: 1694765 -> "1.7 MB". */
export function formatReleaseBytes(bytes: number): string {
  if (bytes < 1_000_000) {
    return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  }
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function isPositiveNumber(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function cleanVersion(raw: string | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const normalized = raw.trim().replace(/^v/i, "");
  return /^\d+\.\d+\.\d+([-+][\w.]+)?$/.test(normalized) ? normalized : null;
}

export function buildFallbackRelease(
  config: ProjectReleaseConfig,
): ProjectReleaseInfo {
  return {
    version: config.fallbackVersion,
    bytes: config.fallbackBytes,
    size: formatReleaseBytes(config.fallbackBytes),
    assetLabel: config.assetLabel,
    releaseUrl: `https://github.com/${config.repo}/releases/latest`,
    downloadUrl: `https://github.com/${config.repo}/releases/latest/download/${config.assetName}`,
    source: "fallback",
  };
}

function readCachedRelease(repo: string): CachedReleaseEntry | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(`${CACHE_PREFIX}${repo}`);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<CachedReleaseEntry>;
    if (
      typeof parsed.fetchedAt !== "number" ||
      !parsed.info ||
      typeof parsed.info.version !== "string" ||
      typeof parsed.info.size !== "string" ||
      typeof parsed.info.bytes !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) {
      return null;
    }
    return {
      fetchedAt: parsed.fetchedAt,
      info: parsed.info,
    };
  } catch {
    return null;
  }
}

function writeCachedRelease(repo: string, info: ProjectReleaseInfo): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const entry: CachedReleaseEntry = { fetchedAt: Date.now(), info };
    window.sessionStorage.setItem(
      `${CACHE_PREFIX}${repo}`,
      JSON.stringify(entry),
    );
  } catch {
    // Ignore quota / private-mode storage errors
  }
}

function findMatchingAsset(
  assets: GithubReleaseAsset[],
  config: ProjectReleaseConfig,
): GithubReleaseAsset | undefined {
  const exact = assets.find((asset) => asset.name === config.assetName);
  if (exact && isPositiveNumber(exact.size)) {
    return exact;
  }
  if (config.assetExtension) {
    const ext = config.assetExtension.toLowerCase();
    return assets.find(
      (asset) =>
        typeof asset.name === "string" &&
        asset.name.toLowerCase().endsWith(ext) &&
        isPositiveNumber(asset.size),
    );
  }
  return undefined;
}

function parseGithubRelease(
  data: GithubReleaseResponse,
  config: ProjectReleaseConfig,
): ProjectReleaseInfo | null {
  const version = cleanVersion(data.tag_name);
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const asset = findMatchingAsset(assets, config);
  if (!version || !asset || !isPositiveNumber(asset.size)) {
    return null;
  }
  return {
    version,
    bytes: asset.size,
    size: formatReleaseBytes(asset.size),
    assetLabel: config.assetLabel,
    releaseUrl:
      typeof data.html_url === "string" && data.html_url.length > 0
        ? data.html_url
        : `https://github.com/${config.repo}/releases/latest`,
    downloadUrl:
      typeof asset.browser_download_url === "string" &&
      asset.browser_download_url.length > 0
        ? asset.browser_download_url
        : `https://github.com/${config.repo}/releases/latest/download/${config.assetName}`,
    source: "github-api",
  };
}

function getOrCreateEntry(config: ProjectReleaseConfig): StoreEntry {
  const existing = releaseStore.get(config.repo);
  if (existing) {
    return existing;
  }

  const cached = readCachedRelease(config.repo);
  const entry: StoreEntry = {
    snapshot: cached ? cached.info : buildFallbackRelease(config),
    fetchedAt: cached ? cached.fetchedAt : 0,
    inFlight: null,
    listeners: new Set(),
  };
  releaseStore.set(config.repo, entry);
  return entry;
}

function notifyListeners(entry: StoreEntry): void {
  for (const listener of entry.listeners) {
    listener();
  }
}

function createTimeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal) {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}

function refreshRelease(config: ProjectReleaseConfig, entry: StoreEntry): void {
  if (typeof window === "undefined") {
    return;
  }
  if (entry.inFlight) {
    return;
  }
  if (entry.fetchedAt > 0 && Date.now() - entry.fetchedAt < CACHE_TTL_MS) {
    return;
  }

  entry.inFlight = fetch(`${API_BASE}/${config.repo}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json" },
    signal: createTimeoutSignal(TIMEOUT_MS),
  })
    .then((res) => {
      if (!res.ok) {
        return null;
      }
      return res.json() as Promise<GithubReleaseResponse>;
    })
    .then((data) => {
      entry.fetchedAt = Date.now();
      if (!data) {
        return;
      }
      const parsed = parseGithubRelease(data, config);
      if (!parsed) {
        return;
      }
      entry.snapshot = parsed;
      writeCachedRelease(config.repo, parsed);
      notifyListeners(entry);
    })
    .catch(() => {
      // Keep fallback/cached snapshot silently on network or rate-limit failure.
      entry.fetchedAt = Date.now();
    })
    .finally(() => {
      entry.inFlight = null;
    });
}

/**
 * Returns live GitHub release metadata (version + asset size) for a project,
 * starting immediately with static fallback values so first paint never shifts.
 */
export function useProjectRelease(
  config?: ProjectReleaseConfig,
): ProjectReleaseInfo | null {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!config) {
        return () => undefined;
      }
      const entry = getOrCreateEntry(config);
      entry.listeners.add(onStoreChange);
      refreshRelease(config, entry);
      return () => {
        entry.listeners.delete(onStoreChange);
      };
    },
    [config],
  );

  const getSnapshot = useCallback((): ProjectReleaseInfo | null => {
    if (!config) {
      return null;
    }
    return getOrCreateEntry(config).snapshot;
  }, [config]);

  const getServerSnapshot = useCallback((): ProjectReleaseInfo | null => {
    if (!config) {
      return null;
    }
    return buildFallbackRelease(config);
  }, [config]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
