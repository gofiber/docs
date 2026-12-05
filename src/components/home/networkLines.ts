// How the network map groups packages into lines.
//
// Middleware ids come from the docs catalog (src/data/catalogs.json); each is
// placed by the job its own doc page describes. A middleware the docs add
// later and this file does not place yet still appears, on the "More" line,
// so the map never drops a package.
import type { CatalogEntry } from '../../types/catalogs';
import { DOCS, catalog, docUrl } from './links';

export type LineKey =
    | 'core'
    | 'security'
    | 'traffic'
    | 'delivery'
    | 'observability'
    | 'app'
    | 'more'
    | 'storage'
    | 'template'
    | 'contrib';

export type Station = {
    id: string;
    label: string;
    href: string;
    /** True when the middleware takes a storage driver through its Storage field. */
    storage?: boolean;
};

export type Line = {
    key: LineKey;
    name: string;
    description: string;
    stations: Station[];
    /** Where the whole line is documented. */
    href: string;
};

type MiddlewareLine = { key: LineKey; name: string; description: string; ids: string[] };

const middlewareLines: MiddlewareLine[] = [
    {
        key: 'security',
        name: 'Security',
        description: 'Authentication, cross-origin rules, CSRF tokens and security headers.',
        ids: ['basicauth', 'keyauth', 'csrf', 'cors', 'helmet', 'encryptcookie', 'hostauthorization'],
    },
    {
        key: 'traffic',
        name: 'Traffic',
        description: 'Rate limits, deadlines, safe retries, proxying and URL rules.',
        ids: ['limiter', 'timeout', 'idempotency', 'proxy', 'redirect', 'rewrite', 'skip', 'earlydata'],
    },
    {
        key: 'delivery',
        name: 'Delivery',
        description: 'Response caching, validation, compression and static files.',
        ids: ['cache', 'etag', 'compress', 'static', 'favicon'],
    },
    {
        key: 'observability',
        name: 'Observability',
        description: 'Request logs, request IDs, timings, health probes and profiling.',
        ids: ['logger', 'requestid', 'responsetime', 'healthcheck', 'pprof', 'expvar'],
    },
    {
        key: 'app',
        name: 'App',
        description: 'Sessions, panic recovery, pagination, configuration, streaming and net/http.',
        ids: ['session', 'recover', 'paginate', 'envvar', 'sse', 'adaptor'],
    },
];

// Middleware whose docs list a Storage option, so any storage driver plugs in.
const takesStorage = new Set(['cache', 'csrf', 'idempotency', 'limiter', 'session']);

// The core line: what Fiber does before any middleware is mounted.
const coreStations: Station[] = [
    { id: 'routing', label: 'Routing', href: `${DOCS}/guide/routing/` },
    { id: 'binding', label: 'Request binding', href: `${DOCS}/api/bind/` },
    { id: 'constraints', label: 'Route constraints', href: `${DOCS}/guide/routing/#constraints` },
    { id: 'errors', label: 'Error handling', href: `${DOCS}/guide/error-handling/` },
    { id: 'client', label: 'HTTP client', href: `${DOCS}/client/rest/` },
    { id: 'testing', label: 'Testing', href: `${DOCS}/api/app/#test` },
    { id: 'hooks', label: 'Hooks and services', href: `${DOCS}/api/hooks/` },
    { id: 'state', label: 'Shared state', href: `${DOCS}/api/state/` },
    { id: 'shutdown', label: 'Graceful shutdown', href: `${DOCS}/api/fiber/#server-shutdown` },
    { id: 'generics', label: 'Type-safe helpers', href: `${DOCS}/api/ctx/` },
];

// Package names are compounds written as one word. A soft hyphen at the
// compound boundary lets a narrow column break the name there, with a hyphen,
// instead of anywhere inside it. Names not listed simply never break.
const COMPOUNDS: [string, string][] = [
    ['azure', 'blob'],
    ['basic', 'auth'],
    ['circuit', 'breaker'],
    ['click', 'house'],
    ['cloudflare', 'kv'],
    ['early', 'data'],
    ['encrypt', 'cookie'],
    ['health', 'check'],
    ['host', 'authorization'],
    ['mock', 'storage'],
    ['request', 'id'],
    ['response', 'time'],
    ['swagger', 'ui'],
    ['test', 'containers'],
    ['test', 'helpers'],
];
const COMPOUND_BREAKS = new Map(COMPOUNDS.map(([head, tail]) => [head + tail, `${head}\u00ad${tail}`]));

const breakable = (id: string): string => COMPOUND_BREAKS.get(id) ?? id;

// Stations are named by package, the name a visitor imports.
const toPackageStation = (entry: CatalogEntry): Station => ({ id: entry.id, label: breakable(entry.id), href: docUrl(entry) });

const toStation = (entry: CatalogEntry): Station => ({
    id: entry.id,
    label: breakable(entry.id),
    href: docUrl(entry),
    storage: takesStorage.has(entry.id),
});

export function networkLines(): Line[] {
    const middleware = catalog('middleware');
    const byId = new Map(middleware.map((entry) => [entry.id, entry]));
    const placed = new Set<string>();

    const lines: Line[] = [
        {
            key: 'core',
            name: 'Fiber core',
            description: 'Built into the framework, before any middleware is mounted.',
            stations: coreStations,
            href: `${DOCS}/`,
        },
    ];

    for (const line of middlewareLines) {
        const stations = line.ids
            .map((id) => byId.get(id))
            .filter((entry): entry is CatalogEntry => entry !== undefined)
            .map((entry) => {
                placed.add(entry.id);
                return toStation(entry);
            });
        if (stations.length > 0) {
            lines.push({ key: line.key, name: line.name, description: line.description, stations, href: `${DOCS}/category/-middleware` });
        }
    }

    const unplaced = middleware.filter((entry) => !placed.has(entry.id)).map(toStation);
    if (unplaced.length > 0) {
        lines.push({
            key: 'more',
            name: 'More',
            description: 'Middleware added to the docs since this map was drawn.',
            stations: unplaced,
            href: `${DOCS}/category/-middleware`,
        });
    }

    return lines;
}

export function ecosystemLines(): Line[] {
    const storage = catalog('storage');
    const template = catalog('template');
    const contrib = catalog('contrib');

    return [
        {
            key: 'storage',
            name: 'Storage drivers',
            description: 'One Storage interface for databases and key-value stores.',
            stations: storage.map(toPackageStation),
            href: `${DOCS}/storage/`,
        },
        {
            key: 'template',
            name: 'Template engines',
            description: 'Server-side rendering through one Views interface.',
            stations: template.map(toPackageStation),
            href: `${DOCS}/template/`,
        },
        {
            key: 'contrib',
            name: 'Contrib packages',
            description: 'Maintained integrations: auth, tracing, metrics, logging, real time and API docs.',
            stations: contrib.map(toPackageStation),
            href: `${DOCS}/contrib/`,
        },
    ];
}
