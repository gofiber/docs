// src/components/home/LatestRelease.tsx
// The latest Fiber release, read from the GitHub API in the browser and
// cached for an hour. Returns null until it is known, or when the API fails or
// rate-limits, so callers simply show nothing extra.
import { useEffect, useState } from 'react';
import ExecutionEnvironment from '@docusaurus/ExecutionEnvironment';

const RELEASE_API = 'https://api.github.com/repos/gofiber/fiber/releases/latest';
const CACHE_KEY = 'github-latest-release:gofiber/fiber';
const CACHE_TTL_MS = 60 * 60 * 1000;

export type ReleaseInfo = {
    tag: string;
    publishedAt: string;
    url: string;
};

type ReleaseCachePayload = ReleaseInfo & { fetchedAt: number };

function readCache(): ReleaseInfo | null {
    try {
        const raw = window.localStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<ReleaseCachePayload>;
        if (
            typeof parsed.tag !== 'string' ||
            typeof parsed.publishedAt !== 'string' ||
            typeof parsed.url !== 'string' ||
            typeof parsed.fetchedAt !== 'number'
        ) {
            return null;
        }
        if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null;
        return { tag: parsed.tag, publishedAt: parsed.publishedAt, url: parsed.url };
    } catch {
        return null;
    }
}

function writeCache(info: ReleaseInfo): void {
    try {
        const payload: ReleaseCachePayload = { ...info, fetchedAt: Date.now() };
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch {
        // Ignore storage errors (private mode/quota).
    }
}

export function useLatestRelease(): ReleaseInfo | null {
    const [release, setRelease] = useState<ReleaseInfo | null>(null);

    useEffect(() => {
        if (!ExecutionEnvironment.canUseDOM) {
            return undefined;
        }

        const cached = readCache();
        if (cached) {
            setRelease(cached);
            return undefined;
        }

        const controller = new AbortController();
        (async () => {
            try {
                const response = await fetch(RELEASE_API, {
                    signal: controller.signal,
                    headers: { Accept: 'application/vnd.github+json' },
                });
                if (!response.ok) return;
                const data = (await response.json()) as {
                    tag_name?: unknown;
                    published_at?: unknown;
                    html_url?: unknown;
                };
                if (
                    typeof data.tag_name === 'string' &&
                    typeof data.published_at === 'string' &&
                    typeof data.html_url === 'string'
                ) {
                    const info: ReleaseInfo = { tag: data.tag_name, publishedAt: data.published_at, url: data.html_url };
                    setRelease(info);
                    writeCache(info);
                }
            } catch {
                // Stay silent: the release line simply shows no tag.
            }
        })();

        return () => controller.abort();
    }, []);

    return release;
}

export function formatReleaseDate(iso: string): string {
    return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}
