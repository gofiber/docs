// First screen: one request drawn as a transit line through real middleware,
// in mount order, to its handler.
import React, { useEffect, useRef } from 'react';
import Link from '@docusaurus/Link';
import InstallCommand from './InstallCommand';
import { ArrowRightIcon } from './icons';
import { DOCS, GET_STARTED, MIDDLEWARE_INDEX, catalog, docUrlFor } from './links';
import styles from './RouteHero.module.scss';

const middlewareDoc = (id: string) => docUrlFor('middleware', id, MIDDLEWARE_INDEX);

// Flags <html> while the hero is on screen, so home.css can keep the floating
// Ask AI pill from covering the route diagram on narrow screens.
function useHeroInView(ref: React.RefObject<HTMLElement | null>) {
    useEffect(() => {
        const element = ref.current;
        if (!element || typeof IntersectionObserver === 'undefined') return undefined;
        const root = document.documentElement;
        const observer = new IntersectionObserver(([entry]) => {
            root.dataset.heroInView = entry.isIntersecting ? 'true' : 'false';
        });
        observer.observe(element);
        return () => {
            observer.disconnect();
            delete root.dataset.heroInView;
        };
    }, [ref]);
}

export default function RouteHero() {
    const middlewareCount = catalog('middleware').length;
    const heroRef = useRef<HTMLElement>(null);
    useHeroInView(heroRef);

    return (
        <section ref={heroRef} className={styles.hero} aria-labelledby="hero-title">
            <div className={styles.inner}>
                <h1 id="hero-title" className={styles.title}>
                    Express-style routing and middleware, <span className={styles.titleEnd}>written in Go.</span>
                </h1>
                <p className={styles.intro}>
                    Fiber runs on Fasthttp. Each request passes through the middleware you mount, in the
                    order you mount it, and then reaches its handler.
                </p>

                {/* Before the diagram in the DOM, so phones show the action in the first screen;
                    desktop draws it under the diagram (see .route and .actions order). */}
                <div className={styles.actions}>
                    <InstallCommand />
                    <Link className={styles.cta} to={GET_STARTED}>
                        Get started <ArrowRightIcon />
                    </Link>
                    <Link className={styles.more} to={MIDDLEWARE_INDEX}>
                        See all {middlewareCount} middleware
                    </Link>
                </div>
                <figure className={styles.route}>
                    <div className={styles.trackWrap}>
                    <ol className={styles.track} aria-label="A request through a Fiber app">
                        <li className={`${styles.stop} ${styles.start}`} style={{ '--i': 0 } as React.CSSProperties}>
                            <span className={styles.name}>Request</span>
                            <span className={styles.mark} aria-hidden="true" />
                            <code className={styles.code}><b>GET</b> /api/users/42</code>
                        </li>
                        <li className={styles.stop} style={{ '--i': 1 } as React.CSSProperties}>
                            <Link className={styles.name} to={middlewareDoc('logger')}>logger</Link>
                            <span className={styles.mark} aria-hidden="true" />
                            <code className={styles.code}>app.Use(logger.New())</code>
                        </li>
                        <li className={styles.stop} style={{ '--i': 2 } as React.CSSProperties}>
                            <Link className={styles.name} to={middlewareDoc('cors')}>cors</Link>
                            <span className={styles.mark} aria-hidden="true" />
                            <code className={styles.code}>app.Use(cors.New())</code>
                        </li>
                        <li className={`${styles.stop} ${styles.interchange}`} style={{ '--i': 3 } as React.CSSProperties}>
                            <Link className={styles.name} to={middlewareDoc('limiter')}>limiter</Link>
                            <span className={styles.mark} aria-hidden="true" />
                            <span className={styles.code} aria-hidden="true" />
                            <div className={styles.branch}>
                                <span className={styles.branchMark} aria-hidden="true" />
                                <Link className={styles.branchName} to={docUrlFor('storage', 'redis', `${DOCS}/storage/`)}>
                                    redis <span className={styles.branchKind}>storage driver</span>
                                </Link>
                                <pre className={styles.branchCode}><code>{`cfg := limiter.Config{
    Storage: redis.New(),
}
app.Use(limiter.New(cfg))`}</code></pre>
                            </div>
                        </li>
                        <li className={`${styles.stop} ${styles.end}`} style={{ '--i': 4 } as React.CSSProperties}>
                            <Link className={styles.name} to={`${DOCS}/guide/routing/`}>handler</Link>
                            <span className={styles.mark} aria-hidden="true" />
                            <code className={styles.code}>app.Get("/api/users/:id", getUser)</code>
                            <div className={styles.response}>
                                <code><b>200 OK</b></code>
                                <code>{'{"id": 42}'}</code>
                            </div>
                        </li>
                    </ol>
                    {/* One request runs the line once on load; purely decorative. */}
                    <span className={styles.train} aria-hidden="true" />
                    </div>
                    <figcaption className={styles.key}>
                        <span className={styles.keyItem}><span className={styles.keyCore} aria-hidden="true" />Fiber core</span>
                        <span className={styles.keyItem}><span className={styles.keyStorage} aria-hidden="true" />Storage driver</span>
                        <span className={styles.keyItem}><span className={styles.keyStation} aria-hidden="true" />Middleware, in mount order</span>
                    </figcaption>
                </figure>

            </div>
        </section>
    );
}
