// Everyday routes: five things every service does, as real Fiber v3 code next
// to what each one answers. The stops on the left are a tab list.
import React, { useRef, useState } from 'react';
import Link from '@docusaurus/Link';
import CodeBlock from '@theme/CodeBlock';
import clsx from 'clsx';
import { DOCS, MIDDLEWARE_INDEX } from './links';
import styles from './Timetable.module.scss';

type Route = {
    key: string;
    name: string;
    hint: string;
    description: React.ReactNode;
    code: string;
    /** Request and what it answers. Only answers the code alone determines. */
    answers: [string, string][];
    doc: { label: string; href: string };
};

const routes: Route[] = [
    {
        key: 'routing',
        name: 'Routing',
        hint: 'Paths, parameters, wildcards',
        description: (
            <>
                Routes are declared Express-style with a method, a path and a handler. Segments
                like <code>:name</code> are read with <code>c.Params</code>, and <code>*</code> matches
                everything below a prefix.
            </>
        ),
        code: `app.Get("/", func(c fiber.Ctx) error {
    return c.SendString("Hello, World!")
})

app.Get("/user/:name", func(c fiber.Ctx) error {
    return c.SendString("Hello, " + c.Params("name"))
})

app.Get("/files/*", func(c fiber.Ctx) error {
    return c.SendString("Path: " + c.Params("*"))
})`,
        answers: [
            ['GET /', 'Hello, World!'],
            ['GET /user/john', 'Hello, john'],
            ['GET /files/css/site.css', 'Path: css/site.css'],
        ],
        doc: { label: 'Routing guide', href: `${DOCS}/guide/routing/` },
    },
    {
        key: 'middleware',
        name: 'Middleware',
        hint: 'Logging and rate limits',
        description: (
            <>
                <code>app.Use</code> mounts middleware into the request cycle, in the order you
                register it. <code>logger.New()</code> logs every request and{' '}
                <code>limiter.New()</code> throttles clients.
            </>
        ),
        code: `import (
    "time"

    "github.com/gofiber/fiber/v3/middleware/limiter"
    "github.com/gofiber/fiber/v3/middleware/logger"
)

// Log every request
app.Use(logger.New())

// 20 requests per 30 seconds per client
app.Use(limiter.New(limiter.Config{
    Max:        20,
    Expiration: 30 * time.Second,
}))`,
        answers: [
            ['Requests 1 to 20 within 30 s', 'Handled, and each one logged'],
            ['Request 21', '429 Too Many Requests, with Retry-After'],
        ],
        doc: { label: 'Middleware overview', href: MIDDLEWARE_INDEX },
    },
    {
        key: 'json',
        name: 'JSON APIs',
        hint: 'Structs in, JSON out',
        description: (
            <>
                <code>c.JSON</code> encodes a struct or a <code>fiber.Map</code> into the response.
                The <code>:id&lt;int&gt;</code> constraint only matches numbers, and{' '}
                <code>fiber.Params</code> reads the segment as an <code>int</code>.
            </>
        ),
        code: `type User struct {
    ID   int    \`json:"id"\`
    Name string \`json:"name"\`
}

app.Get("/api/users/:id<int>", func(c fiber.Ctx) error {
    id := fiber.Params[int](c, "id")
    return c.JSON(User{ID: id, Name: "Gopher"})
})`,
        answers: [
            ['GET /api/users/42', '{"id":42,"name":"Gopher"}'],
            ['GET /api/users/abc', '404 Not Found'],
        ],
        doc: { label: 'Context API', href: `${DOCS}/api/ctx/` },
    },
    {
        key: 'static',
        name: 'Static files',
        hint: 'A directory, served',
        description: (
            <>
                <code>static.New</code> serves HTML, CSS, JavaScript and images from a directory,
                with options for compression, caching and directory browsing.
            </>
        ),
        code: `import "github.com/gofiber/fiber/v3/middleware/static"

app.Get("/*", static.New("./public"))`,
        answers: [
            ['GET /hello.html', './public/hello.html'],
            ['GET /css/style.css', './public/css/style.css'],
        ],
        doc: { label: 'Static middleware', href: `${DOCS}/middleware/static/` },
    },
    {
        key: 'templates',
        name: 'Templates',
        hint: 'Server-side rendering',
        description: (
            <>
                Set a <code>Views</code> engine and <code>c.Render</code> fills a template on the
                server. Engines share one interface, so handlers stay the same when you switch.
            </>
        ),
        code: `import "github.com/gofiber/template/html/v3"

app := fiber.New(fiber.Config{
    Views: html.New("./views", ".html"),
})

app.Get("/", func(c fiber.Ctx) error {
    return c.Render("index", fiber.Map{
        "Title": "Hello, World!",
    })
})`,
        answers: [['GET /', 'views/index.html, rendered with Title "Hello, World!"']],
        doc: { label: 'Template engines', href: `${DOCS}/template/` },
    },
];

export default function Timetable() {
    const [active, setActive] = useState(0);
    const tabs = useRef<(HTMLButtonElement | null)[]>([]);
    const route = routes[active];

    function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
        const last = routes.length - 1;
        const next =
            event.key === 'ArrowDown' || event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
            : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
            : event.key === 'Home' ? 0
            : event.key === 'End' ? last
            : null;
        if (next === null) return;
        event.preventDefault();
        setActive(next);
        tabs.current[next]?.focus();
    }

    return (
        <section className={styles.timetable} aria-labelledby="timetable-title">
            <div className={styles.inner}>
                <h2 id="timetable-title" className={styles.title}>Everyday routes</h2>
                <p className={styles.intro}>
                    Real Fiber v3 code for what every service does, next to what it answers.
                </p>

                <div className={styles.board}>
                    <div className={styles.stops} role="tablist" aria-label="Everyday routes" aria-orientation="vertical">
                        {routes.map((item, index) => (
                            <button
                                key={item.key}
                                ref={(element) => { tabs.current[index] = element; }}
                                type="button"
                                role="tab"
                                id={`route-tab-${item.key}`}
                                aria-controls={`route-panel-${item.key}`}
                                aria-selected={index === active}
                                tabIndex={index === active ? 0 : -1}
                                className={clsx(styles.stop, index === active && styles.stopActive)}
                                onClick={() => setActive(index)}
                                onKeyDown={(event) => onKeyDown(event, index)}
                            >
                                <span className={styles.stopMark} aria-hidden="true" />
                                <span className={styles.stopName}>{item.name}</span>
                                <span className={styles.stopHint}>{item.hint}</span>
                            </button>
                        ))}
                    </div>

                    <div
                        className={styles.panel}
                        role="tabpanel"
                        id={`route-panel-${route.key}`}
                        aria-labelledby={`route-tab-${route.key}`}
                    >
                        <p className={styles.description}>{route.description}</p>
                        <div className={styles.code}>
                            <CodeBlock language="go">{route.code}</CodeBlock>
                        </div>
                        <dl className={styles.answers} aria-label="What it answers">
                            {route.answers.map(([request, answer]) => (
                                <div key={request} className={styles.answer}>
                                    <dt><code>{request}</code></dt>
                                    <dd><code>{answer}</code></dd>
                                </div>
                            ))}
                        </dl>
                        <Link className={styles.doc} to={route.doc.href}>{route.doc.label}</Link>
                    </div>
                </div>
            </div>
        </section>
    );
}
