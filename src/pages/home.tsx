import React from 'react';
import Layout from '@theme/Layout';
import Head from '@docusaurus/Head';
import RouteHero from '../components/home/RouteHero';
import Network from '../components/home/Network';
import Timetable from '../components/home/Timetable';
import Operators from '../components/home/Operators';
import Terminus from '../components/home/Terminus';

// gofiber.io, drawn as a transit diagram: one request's route in the first
// screen, then the network of everything that ships with Fiber.
export default function Home() {
    return (
        <Layout
            title="Fiber"
            description="An Express-inspired web framework written in Go."
            wrapperClassName="fiber-home"
        >
            <Head>
                <link rel="canonical" href="https://gofiber.io/" />
            </Head>
            <main>
                <RouteHero />
                <Network />
                <Timetable />
                <Operators />
                <Terminus />
            </main>
        </Layout>
    );
}
