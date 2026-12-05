// Shared destinations and catalog access for the gofiber.io page.
import catalogsFile from '../../data/catalogs.json';
import type { CatalogEntry, CatalogKey, CatalogsFile } from '../../types/catalogs';

export const DOCS = 'https://docs.gofiber.io';
export const GET_STARTED = `${DOCS}/`;
export const MIDDLEWARE_INDEX = `${DOCS}/category/-middleware`;
export const INSTALL_COMMAND = 'go get github.com/gofiber/fiber/v3';

// Package names, counts and doc paths come from the docs, generated into
// catalogs.json by scripts/generate-catalogs.mjs before every build.
const { catalogs } = catalogsFile as CatalogsFile;

export function catalog(key: CatalogKey): CatalogEntry[] {
    return catalogs[key];
}

export function docUrl(entry: CatalogEntry): string {
    return DOCS + entry.path;
}

/** Doc URL of one catalog entry by id, or the catalog's index when it is gone. */
export function docUrlFor(key: CatalogKey, id: string, fallback: string): string {
    const entry = catalogs[key].find((item) => item.id === id);
    return entry ? docUrl(entry) : fallback;
}
