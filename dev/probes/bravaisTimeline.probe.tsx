import React, { Suspense } from 'react';
import type { ProbeDefinition } from './definition';

// Load the real BravaisStage only when running the timeline probe.

const Stage = React.lazy(() => import('./bravais-timeline/BravaisTimelineProbe'));

export default {
    id: 'bravaisTimeline',
    title: 'Bravais · Listening history',
    description: 'Native wall expansion, timeline selection, playback actions and album cover flights.',
    Component: () => <Suspense fallback={null}><Stage /></Suspense>,
} satisfies ProbeDefinition;
