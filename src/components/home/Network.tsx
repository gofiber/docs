// The network map: the core line, the middleware lines, and the ecosystem
// interchanges. Every station is a link to its doc page.
import React from 'react';
import Link from '@docusaurus/Link';
import clsx from 'clsx';
import { catalog } from './links';
import { ecosystemLines, networkLines, type Line } from './networkLines';
import styles from './Network.module.scss';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const spelled = (n: number): string => WORDS[n] ?? String(n);

function LineStrip({ line }: { line: Line }) {
    const headingId = `line-${line.key}`;

    return (
        <div className={styles.line} style={{ '--line': `var(--tr-${line.key === 'more' ? 'app' : line.key})` } as React.CSSProperties}>
            <div className={styles.lineHead}>
                <span className={styles.swatch} aria-hidden="true" />
                <h4 id={headingId} className={styles.lineName}>
                    <Link to={line.href}>{line.name}</Link>
                    <span className={styles.count}>{line.stations.length}</span>
                </h4>
                <p className={styles.lineDesc}>{line.description}</p>
            </div>
            {/* The wrapper is the size container the snake layout reads its column count from. */}
            <div className={styles.stationsWrap}>
                <ol className={styles.stations} aria-labelledby={headingId}>
                    {line.stations.map((station) => (
                        <li key={station.id} className={clsx(styles.station, station.storage && styles.interchange)}>
                            <Link to={station.href}>
                                {station.label}
                                {station.storage && <span className="tr-sr-only"> (takes a storage driver)</span>}
                            </Link>
                        </li>
                    ))}
                </ol>
            </div>
        </div>
    );
}

export default function Network() {
    const counts = {
        middleware: catalog('middleware').length,
        storage: catalog('storage').length,
        template: catalog('template').length,
        contrib: catalog('contrib').length,
    };
    const lines = networkLines();
    const middlewareLineCount = lines.filter((line) => line.key !== 'core').length;

    return (
        <section className={styles.network} aria-labelledby="network-title">
            <div className={styles.inner}>
                <header className={styles.head}>
                    <h2 id="network-title" className={styles.title}>Everything that ships with Fiber</h2>
                    <p className={styles.intro}>
                        The core line is built in. {spelled(middlewareLineCount)} lines
                        group the {counts.middleware} middleware by the job their docs describe, and the
                        interchanges connect the {counts.storage} storage drivers, {counts.template} template
                        engines and {counts.contrib} contrib packages the same team maintains. Every station
                        opens its docs.
                    </p>
                    <p className={styles.key}>
                        <span className={styles.keyItem}><span className={styles.keyStation} aria-hidden="true" />Station</span>
                        <span className={styles.keyItem}><span className={styles.keyInterchange} aria-hidden="true" />Takes a storage driver</span>
                    </p>
                </header>

                <h3 className={styles.group}>Core and middleware</h3>
                <div className={styles.map}>
                    {lines.map((line) => <LineStrip key={line.key} line={line} />)}
                </div>

                <h3 className={styles.group}>Interchanges</h3>
                <p className={styles.groupNote}>
                    Storage drivers share one interface, so session, cache, limiter, CSRF and idempotency take any of them.
                </p>
                <div className={styles.map}>
                    {ecosystemLines().map((line) => <LineStrip key={line.key} line={line} />)}
                </div>
            </div>
        </section>
    );
}
