import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { STORY_TOPICS_ENABLED } from '$app/env/private';
import {
	jevModel,
	jevPricePerMillion,
	topicVersion,
	validTopics,
	type TopicCatalog
} from '#lib/story-topics';

export const GET: import('./$types').RequestHandler = async ({ url }) => {
	const db = env.STORY_TOPICS;
	if (!STORY_TOPICS_ENABLED || !db) return json({ unavailable: true }, { status: 503 });
	const cacheUrl = new URL(url.pathname, url.origin);
	cacheUrl.searchParams.set('catalog', '3');
	const key = new Request(cacheUrl);
	const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default;
	try {
		const cached = await cache?.match(key);
		if (cached) return new Response(cached.body, cached);
	} catch {
		// An unavailable edge cache does not prevent reading public labels.
	}

	try {
		const [labels, stats] = await Promise.all([
			db
				.prepare(
					'SELECT story_id, topics FROM story_topics WHERE vocabulary BETWEEN 1 AND ? ORDER BY updated_at DESC LIMIT 1000'
				)
				.bind(topicVersion)
				.all<{ story_id: number; topics: string }>(),
			db
				.prepare('SELECT attempted, labeled, input_tokens FROM topic_runs WHERE id = 1')
				.first<{ attempted: number; labeled: number; input_tokens: number }>()
		]);
		const payload: TopicCatalog = {
			stories: Object.fromEntries(
				labels.results.map(({ story_id, topics }) => [story_id, validTopics(JSON.parse(topics))])
			),
			pilot: {
				model: jevModel,
				attempted: stats?.attempted ?? 0,
				labeled: stats?.labeled ?? 0,
				inputTokens: stats?.input_tokens ?? 0,
				pricePerMillion: jevPricePerMillion
			}
		};
		const maxAge = payload.pilot.attempted < 100 ? 30 : 300;
		const response = json(payload, {
			headers: { 'Cache-Control': `public, max-age=${maxAge}, s-maxage=${maxAge}` }
		});
		try {
			await cache?.put(key, response.clone());
		} catch {
			/* Keep the response available if cache storage fails. */
		}
		return response;
	} catch {
		return json({ unavailable: true }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
	}
};
