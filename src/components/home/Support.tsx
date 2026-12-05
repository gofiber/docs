import React from 'react';
import Heading from '@theme/Heading';
import {useColorMode} from '@docusaurus/theme-common';
import styles from './Support.module.scss';
import shared from './shared.module.scss';

const DISCORD_INVITE = 'https://gofiber.io/discord';
const DISCORD_WIDGET = 'https://discord.com/widget?id=704680098577514527';

export default function Support() {
    // Initialized from the page after hydration, so the widget matches the site theme.
    const {colorMode} = useColorMode();

    return (
        <section data-stripe>
            <div className={shared.mid}>
                <div className={styles.supportCols}>
                    <div>
                        <Heading as="h2" id="help-support">Help &amp; Support</Heading>
                        <p>
                            Join our community on{' '}
                            <a className={shared.inlineLink} href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">
                                <strong>Discord</strong>
                            </a>
                            : ask questions, share, help others.
                        </p>
                    </div>
                    <div className={styles.discordIframeWrap}>
                        {/* Lazy: the widget pulls about 2.7 MB (member avatars, scripts, a font)
                            and sits near the end of the page, so only visitors who reach it pay. */}
                        <iframe
                            src={`${DISCORD_WIDGET}&theme=${colorMode}`}
                            width="350"
                            height="300"
                            frameBorder={0}
                            loading="lazy"
                            title="Fiber community on Discord"
                        />
                    </div>
                </div>
            </div>
        </section>
    );
}
