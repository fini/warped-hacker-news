import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { broadTopicIds, jevModel, topicVersion } from '../../src/lib/story-topics';
import { ingest } from './worker';

it('resumes after the pilot, enforces a UTC-day budget, and reuses previous labels', async () => {
	const proxy = await getPlatformProxy<Pick<Parameters<typeof ingest>[0], 'STORY_TOPICS'>>({
		configPath: 'workers/enrichment/wrangler.jsonc',
		persist: false,
		remoteBindings: false,
		envFiles: []
	});
	const db = proxy.env.STORY_TOPICS;
	const env = {
		STORY_TOPICS: db,
		TYPESAFE_API_KEY: 'test-key',
		JEV_ENABLED: 'true',
		JEV_PILOT_STORIES: '100'
	};
	const originalFetch = globalThis.fetch;
	const label = vi.fn(() =>
		Response.json({
			model: jevModel,
			answers: Object.fromEntries(broadTopicIds.map((id) => [id, { type: 'noul', noul: 0.1 }])),
			usage: { input_tokens: 123 }
		})
	);
	const fixtureFetch: typeof fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : input);
		if (url.hostname === 'api.typesafe.ai') return label();
		if (url.hostname === 'hacker-news.firebaseio.com') {
			if (url.pathname === '/v0/topstories.json') return Response.json([1, 2, 3, 4]);
			const id = Number(url.pathname.match(/^\/v0\/item\/(\d+)\.json$/)?.[1]);
			return Response.json({ id, title: `Fixture ${id}` });
		}
		return originalFetch(input, init);
	};
	try {
		for (const migration of ['0001_story_topics.sql', '0002_daily_budget.sql']) {
			const sql = await readFile(new URL(`./migrations/${migration}`, import.meta.url), 'utf8');
			await db.batch(
				sql
					.split(';')
					.map((part) => part.trim())
					.filter(Boolean)
					.map((part) => db.prepare(part))
			);
		}
		await db
			.prepare('UPDATE topic_runs SET attempted = 100, labeled = 100, input_tokens = 119033')
			.run();
		await db
			.prepare(
				"INSERT INTO story_topics VALUES (1, 'Current labels', '', ?, '[]', 'other', 0), (2, 'Older labels', '', ?, '[\"dev\"]', 'other', 0)"
			)
			.bind(topicVersion, topicVersion - 1)
			.run();

		vi.stubGlobal('fetch', fixtureFetch);
		vi.setSystemTime(new Date('2026-12-03T23:59:00Z'));
		await ingest(env);
		expect(label).not.toHaveBeenCalled();

		const ongoing = { ...env, JEV_DAILY_STORIES: '2' };
		await Promise.all([ingest(ongoing), ingest(ongoing)]);
		await ingest(ongoing);
		expect(label).toHaveBeenCalledTimes(2);
		expect(
			await db.prepare('SELECT vocabulary FROM story_topics WHERE story_id = 2').first('vocabulary')
		).toBe(topicVersion - 1);

		vi.setSystemTime(new Date('2026-12-04T00:01:00Z'));
		await ingest(ongoing);
		expect(label).toHaveBeenCalledTimes(3);
		expect(
			await db.prepare('SELECT vocabulary FROM story_topics WHERE story_id = 2').first('vocabulary')
		).toBe(topicVersion);
		expect(
			await db
				.prepare('SELECT attempted, labeled, input_tokens, daily_attempted FROM topic_runs')
				.first()
		).toEqual({
			attempted: 103,
			labeled: 103,
			input_tokens: 119402,
			daily_attempted: 1
		});
	} finally {
		vi.unstubAllGlobals();
		vi.useRealTimers();
		await proxy.dispose();
	}
}, 20_000);
