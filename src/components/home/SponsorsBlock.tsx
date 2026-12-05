import React from 'react';
import Heading from '@theme/Heading';
import ThemedImage from '@theme/ThemedImage';
import styles from './SponsorsBlock.module.scss';
import shared from './shared.module.scss';

interface Sponsor {
    name: string;
    url: string;
    /**
     * Logo source. Accepts an external URL (preferred so we don't ship binary
     * assets in the repo) or a path under `/img/sponsors/`. SVG preferred so
     * the logo scales cleanly.
     */
    logo: string;
    /** Optional logo variant shown in dark mode. Defaults to `logo`. */
    logoDark?: string;
}

// Curated list of top-tier ($100+/month) GitHub Sponsors with their official
// branding. Update when a new top-tier sponsor joins or an existing one leaves.
// The long tail of supporters lives on the gofiber sponsors page and is
// auto-synced into each repository README by .github/workflows/sync-sponsors.yml.
const sponsors: Sponsor[] = [
    {
        name: 'CodeRabbit',
        url: 'https://www.coderabbit.ai/?utm_source=gofiber&utm_medium=sponsor&utm_content=homepage',
        logo: 'https://www.coderabbit.ai/images/logo-orange.svg',
        logoDark: 'https://www.coderabbit.ai/images/logo-dark.svg',
    },
    {
        name: 'Blacksmith',
        url: 'https://blacksmith.sh/?utm_source=gofiber&utm_medium=sponsor&utm_content=homepage',
        logo: 'https://raw.githubusercontent.com/gofiber/.github/main/assets/sponsors/blacksmith.png',
    },
];

// Sponsors who contribute tooling rather than money (IDE licenses, AI credits).
// Rendered one tier down from the paid sponsors above.
const toolSponsors: Sponsor[] = [
    {
        name: 'JetBrains',
        url: 'https://www.jetbrains.com/?from=gofiber',
        logo: 'https://github.com/JetBrains.png?size=144',
    },
    {
        name: 'OpenAI',
        url: 'https://openai.com/?utm_source=gofiber&utm_medium=sponsor&utm_content=homepage',
        logo: 'https://github.com/openai.png?size=144',
    },
    {
        name: 'Anthropic',
        url: 'https://www.anthropic.com/?utm_source=gofiber&utm_medium=sponsor&utm_content=homepage',
        logo: 'https://github.com/anthropics.png?size=144',
    },
];

function SponsorLink({ sponsor }: { sponsor: Sponsor }) {
    return (
        <a
            href={sponsor.url}
            target="_blank"
            rel="noopener noreferrer"
            title={sponsor.name}
            className={styles.sponsor}
        >
            <ThemedImage
                alt={sponsor.name}
                sources={{
                    light: sponsor.logo,
                    dark: sponsor.logoDark ?? sponsor.logo,
                }}
            />
        </a>
    );
}

export default function SponsorsBlock() {
    if (sponsors.length === 0) return null;

    return (
        <section data-stripe>
            <div className={shared.mid}>
                <Heading as="h2" id="official-sponsors" className={shared.center}>Official Sponsors</Heading>
                <p className={shared.center}>
                    Fiber is supported by these organisations. Want to join them?{' '}
                    <a
                        className={shared.inlineLink}
                        href="https://github.com/sponsors/gofiber"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Become a sponsor on GitHub
                    </a>
                    .
                </p>
                <div className={styles.sponsors}>
                    {sponsors.map((sponsor) => (
                        <SponsorLink key={sponsor.url} sponsor={sponsor} />
                    ))}
                </div>
                {toolSponsors.length > 0 && (
                    <>
                        <p className={`${shared.center} ${styles.toolsLabel}`}>
                            <strong>Tool Sponsors</strong> - supporting Fiber with free IDE
                            licenses and AI credits.
                        </p>
                        <div className={`${styles.sponsors} ${styles.tools}`}>
                            {toolSponsors.map((sponsor) => (
                                <SponsorLink key={sponsor.url} sponsor={sponsor} />
                            ))}
                        </div>
                    </>
                )}
            </div>
        </section>
    );
}
