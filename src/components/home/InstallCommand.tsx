// The install command, copyable where the visitor already is.
import React, { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { CheckIcon, CopyIcon } from './icons';
import { INSTALL_COMMAND } from './links';
import styles from './InstallCommand.module.scss';

type Props = { className?: string };

export default function InstallCommand({ className }: Props) {
    const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
    const codeRef = useRef<HTMLElement>(null);
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(timer.current), []);

    async function copy() {
        window.clearTimeout(timer.current);
        try {
            await navigator.clipboard.writeText(INSTALL_COMMAND);
            setState('copied');
        } catch {
            // Clipboard refused (insecure context, permissions): select the
            // command so the visitor can copy it by hand.
            const selection = window.getSelection();
            if (selection && codeRef.current) {
                const range = document.createRange();
                range.selectNodeContents(codeRef.current);
                selection.removeAllRanges();
                selection.addRange(range);
            }
            setState('failed');
        }
        timer.current = window.setTimeout(() => setState('idle'), 2400);
    }

    return (
        <div className={clsx(styles.install, className)}>
            <code className={styles.command}>
                <span className={styles.prompt} aria-hidden="true">$ </span>
                {/* A narrow screen may break after any slash but the last, so the
                    module path wraps at a segment and keeps "fiber/v3" whole. */}
                <span ref={codeRef}>
                    {INSTALL_COMMAND.split('/').map((part, index, parts) => (
                        <React.Fragment key={index}>
                            {part}
                            {index < parts.length - 1 && <>/{index < parts.length - 2 && <wbr />}</>}
                        </React.Fragment>
                    ))}
                </span>
            </code>
            <button type="button" className={styles.copy} onClick={copy}>
                {state === 'copied' ? <CheckIcon /> : <CopyIcon />}
                <span>{state === 'copied' ? 'Copied' : 'Copy'}</span>
            </button>
            <span className="tr-sr-only" role="status">
                {state === 'copied' ? 'Install command copied' : state === 'failed' ? 'Copy failed. The command is selected; press Ctrl+C to copy it.' : ''}
            </span>
        </div>
    );
}
