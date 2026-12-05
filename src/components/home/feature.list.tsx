import React from 'react';

export type FeatureItem = {
  title?: string;
  description?: React.ReactNode;
  code?: string;
  right?: React.ReactNode;
  layout?: 'split' | 'full' | 'pair';
  columns?: { title: string; description: React.ReactNode }[];
};

// Most feature content lives in the "Fiber in Action" tab box and the
// "More in the Box" matrix; only full-width showcases remain here.
export const features: FeatureItem[] = [
  {
    title: 'Extreme Performance',
    layout: 'full',
    description: (
      <>
        <div>
          Since Fiber is built on top of Fasthttp, your apps will enjoy unmatched performance! Don't believe us? Here's a benchmark that proves how Fiber shines compared to other frameworks:
        </div><br/>
        <img
          src="/img/benchmark-pipeline.png"
          alt="Bar chart of requests per second for 44 Go web frameworks and routers in a pipelining benchmark, each run with 0, 10, 100 and 500 ms of handler processing time. Fiber and most other fasthttp-based frameworks lead at roughly 250,000 to 350,000 requests per second; most of the rest stay below 50,000."
          width={1024}
          height={600}
          loading="lazy"
          decoding="async"
        />
      </>
    ),
  },
];
