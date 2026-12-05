// The end of the line: one more way in, for visitors who read to the bottom.
import React from 'react';
import Link from '@docusaurus/Link';
import InstallCommand from './InstallCommand';
import { ArrowRightIcon } from './icons';
import { DOCS, GET_STARTED } from './links';
import cta from './Cta.module.scss';
import styles from './Terminus.module.scss';

export default function Terminus() {
    return (
        <section className={styles.terminus} aria-labelledby="terminus-title">
            <div className={styles.inner}>
                <span className={styles.mark} aria-hidden="true" />
                <div className={styles.body}>
                    <h2 id="terminus-title" className={styles.title}>Start with one route.</h2>
                    <p className={styles.text}>
                        Install Fiber, write a handler, mount middleware as you need it, and ship one binary.
                    </p>
                    <div className={styles.actions}>
                        <InstallCommand />
                        <Link className={cta.cta} to={GET_STARTED}>
                            Get started <ArrowRightIcon />
                        </Link>
                    </div>
                    <p className={styles.links}>
                        <Link to={`${DOCS}/recipes/`}>Browse recipes</Link>
                        <Link to={`${DOCS}/extra/faq/`}>Read the FAQ</Link>
                    </p>
                </div>
            </div>
        </section>
    );
}
