// Sponsors, community and the release line: who keeps the network running.
import React from 'react';
import Link from '@docusaurus/Link';
import ThemedImage from '@theme/ThemedImage';
import clsx from 'clsx';
import { BookIcon, ChatIcon, DiscordIcon, GitHubIcon } from './icons';
import { DOCS } from './links';
import { formatReleaseDate, useLatestRelease } from './LatestRelease';
import styles from './Operators.module.scss';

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
    /** The logo is a full badge with its own background, so it gets more height. */
    badge?: boolean;
    /** Intrinsic size of the light logo, so its box is reserved before it loads. */
    size: [number, number];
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
        size: [2152, 314],
    },
    {
        name: 'Blacksmith',
        url: 'https://blacksmith.sh/?utm_source=gofiber&utm_medium=sponsor&utm_content=homepage',
        logo: 'https://raw.githubusercontent.com/gofiber/.github/main/assets/sponsors/blacksmith.png',
        badge: true,
        size: [736, 252],
    },
];

// Sponsors who contribute tooling rather than money (IDE licenses, AI credits).
const toolSponsors: Sponsor[] = [
    {
        name: 'JetBrains',
        url: 'https://www.jetbrains.com/?from=gofiber',
        logo: 'https://github.com/JetBrains.png?size=144',
        size: [144, 144],
    },
    {
        name: 'OpenAI',
        url: 'https://openai.com/?utm_source=gofiber&utm_medium=sponsor&utm_content=homepage',
        logo: 'https://github.com/openai.png?size=144',
        size: [144, 144],
    },
    {
        name: 'Anthropic',
        url: 'https://www.anthropic.com/?utm_source=gofiber&utm_medium=sponsor&utm_content=homepage',
        logo: 'https://github.com/anthropics.png?size=144',
        size: [144, 144],
    },
];

// Opens the Inkeep "Ask AI" chat when the widget is present; otherwise the
// link falls through to the docs site, which always has the widget.
// The widget renders shadow hosts with ids like "inkeep-shadow:r1:"; the
// floating chat pill is the host containing exactly one button.
function openAskAI(event: React.MouseEvent<HTMLAnchorElement>) {
    const hosts = Array.from(document.querySelectorAll<HTMLElement>('[id^="inkeep-shadow"]'));
    for (const host of hosts) {
        const buttons = host.shadowRoot?.querySelectorAll('button') ?? [];
        if (buttons.length === 1) {
            event.preventDefault();
            (buttons[0] as HTMLElement).click();
            return;
        }
    }
}

function SponsorLink({ sponsor, tool }: { sponsor: Sponsor; tool?: boolean }) {
    return (
        <a
            href={sponsor.url}
            target="_blank"
            rel="noopener noreferrer"
            className={clsx(tool ? styles.toolSponsor : styles.sponsor, sponsor.badge && styles.badge)}
        >
            <ThemedImage
                alt={sponsor.name}
                width={sponsor.size[0]}
                height={sponsor.size[1]}
                loading="lazy"
                decoding="async"
                sources={{ light: sponsor.logo, dark: sponsor.logoDark ?? sponsor.logo }}
            />
        </a>
    );
}

const releases = [
    { label: 'v1.x', href: `${DOCS}/v1.x/` },
    { label: 'v2.x', href: `${DOCS}/v2.x/` },
];

export default function Operators() {
    const latest = useLatestRelease();

    return (
        <section className={styles.operators} aria-labelledby="operators-title">
            <div className={styles.inner}>
                <h2 id="operators-title" className={styles.title}>Sponsors and community</h2>

                <div className={styles.grid}>
                    <div className={styles.sponsorsCol}>
                        <p className={styles.text}>
                            Fiber is supported by these organisations. Want to join them?{' '}
                            <a className={styles.inline} href="https://github.com/sponsors/gofiber" target="_blank" rel="noopener noreferrer">
                                Become a sponsor on GitHub
                            </a>
                            .
                        </p>
                        <div className={styles.logos}>
                            {sponsors.map((sponsor) => <SponsorLink key={sponsor.url} sponsor={sponsor} />)}
                        </div>
                        <p className={styles.toolsLabel}>
                            Tool sponsors, supporting Fiber with free IDE licenses and AI credits:
                        </p>
                        <div className={styles.logos}>
                            {toolSponsors.map((sponsor) => <SponsorLink key={sponsor.url} sponsor={sponsor} tool />)}
                        </div>
                    </div>

                    <div>
                        <h3 className={styles.subtitle}>Community</h3>
                        <ul className={styles.community}>
                            <li>
                                <a href="https://gofiber.io/discord" target="_blank" rel="noopener noreferrer">
                                    <DiscordIcon className={styles.icon} />
                                    <span><strong>Discord</strong> Ask questions, share, help others.</span>
                                </a>
                            </li>
                            <li>
                                <a href="https://github.com/gofiber/fiber" target="_blank" rel="noopener noreferrer">
                                    <GitHubIcon className={styles.icon} />
                                    <span><strong>GitHub</strong> Issues, discussions and contributions.</span>
                                </a>
                            </li>
                            <li>
                                <a href={`${DOCS}/`} onClick={openAskAI}>
                                    <ChatIcon className={styles.icon} />
                                    <span><strong>Ask AI</strong> Questions answered from the docs.</span>
                                </a>
                            </li>
                            <li>
                                <a href="https://github.com/gofiber/awesome-fiber" target="_blank" rel="noopener noreferrer">
                                    <BookIcon className={styles.icon} />
                                    <span><strong>Awesome Fiber</strong> Projects and articles from the community.</span>
                                </a>
                            </li>
                        </ul>
                    </div>
                </div>

                <div className={styles.releases}>
                    <h3 className={styles.subtitle}>Release line</h3>
                    <ol className={styles.releaseLine}>
                        {releases.map((release) => (
                            <li key={release.label} className={styles.release}>
                                <Link to={release.href}>{release.label}</Link>
                                <span className={styles.releaseNote}>Docs</span>
                            </li>
                        ))}
                        <li className={`${styles.release} ${styles.current}`}>
                            <Link to={`${DOCS}/`}>v3.x</Link>
                            <span className={styles.releaseNote}>
                                {latest ? (
                                    <a href={latest.url} target="_blank" rel="noopener noreferrer">
                                        Latest release {latest.tag}, {formatReleaseDate(latest.publishedAt)}
                                    </a>
                                ) : (
                                    'Current'
                                )}
                            </span>
                        </li>
                    </ol>
                </div>
            </div>
        </section>
    );
}
