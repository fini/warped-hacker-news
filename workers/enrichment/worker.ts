import type { D1Database } from '@cloudflare/workers-types';
import { domain } from '../../src/lib/hn';
import { topicVersion } from '../../src/lib/story-topics';
import { JevError, labelStory } from './jev';

interface Env {
	STORY_TOPICS: D1Database;
	TYPESAFE_API_KEY?: string;
	JEV_ENABLED?: string;
	JEV_PILOT_STORIES?: string;
	JEV_DAILY_STORIES?: string;
}
const hnBase = 'https://hacker-news.firebaseio.com/v0/';
const minute = 60_000;
const day = 24 * 60 * minute;
const attemptsInBudget = `CASE WHEN ?1 = 0 THEN attempted
  WHEN budget_day = ?2 THEN daily_attempted ELSE 0 END`;

async function hn<T>(path: string): Promise<T> {
	const response = await fetch(hnBase + path + '.json', { signal: AbortSignal.timeout(5000) });
	if (!response.ok) throw new Error('HN unavailable');
	return response.json() as Promise<T>;
}

export async function ingest(env: Env) {
	const key = env.TYPESAFE_API_KEY;
	const daily = env.JEV_DAILY_STORIES !== undefined;
	const limit = Number(env.JEV_DAILY_STORIES ?? env.JEV_PILOT_STORIES);
	if (
		env.JEV_ENABLED !== 'true' ||
		!key ||
		!Number.isSafeInteger(limit) ||
		limit < 1 ||
		(!daily && limit > 100)
	)
		return;
	const db = env.STORY_TOPICS;
	const now = Date.now();
	const lease = now + 4 * minute;
	const locked = await db
		.prepare(
			`UPDATE topic_runs SET lease_until = ?3
  WHERE id = 1 AND lease_until <= ?4 AND pause_until <= ?4 AND (${attemptsInBudget}) < ?5`
		)
		.bind(Number(daily), Math.floor(now / day), lease, now, limit)
		.run();
	if (!locked.meta.changes) return;

	try {
		const top = await hn<number[]>('topstories');
		if (!Array.isArray(top)) return;
		const ids = [...new Set(top.filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, 100);
		const candidates = JSON.stringify(ids);
		const [classified, retrying] = await db.batch<{ story_id: number; vocabulary?: number }>([
			db
				.prepare(
					'SELECT story_id, vocabulary FROM story_topics WHERE story_id IN (SELECT value FROM json_each(?))'
				)
				.bind(candidates),
			db
				.prepare(
					'SELECT story_id FROM topic_attempts WHERE story_id IN (SELECT value FROM json_each(?)) AND (retry_after > ? OR attempts >= 3)'
				)
				.bind(candidates, now)
		]);
		const versions = new Map(classified.results.map((row) => [row.story_id, row.vocabulary]));
		const retryLater = new Set(retrying.results.map((row) => row.story_id));
		const eligible = ids.filter((id) => !retryLater.has(id) && versions.get(id) !== topicVersion);
		const selected = [
			...eligible.filter((id) => !versions.has(id)),
			...eligible.filter((id) => versions.has(id))
		].slice(0, 5);
		const stories = await Promise.allSettled(
			selected.map((id) =>
				hn<{
					id?: number;
					title?: string;
					url?: string;
					dead?: boolean;
					deleted?: boolean;
				} | null>(`item/${id}`)
			)
		);

		for (const result of stories) {
			if (result.status !== 'fulfilled') continue;
			const item = result.value;
			if (
				!item ||
				typeof item.id !== 'number' ||
				!selected.includes(item.id) ||
				!item.title ||
				item.dead ||
				item.deleted
			)
				continue;
			const state = { title: item.title.slice(0, 300), hostname: domain(item.url).slice(0, 253) };
			const reservedAt = Date.now();
			const reserved = await db
				.prepare(
					`UPDATE topic_runs SET attempted = attempted + 1,
      daily_attempted = CASE WHEN budget_day = ?2 THEN daily_attempted + 1 ELSE 1 END,
      budget_day = ?2
    WHERE id = 1 AND lease_until = ?3 AND lease_until > ?4 AND (${attemptsInBudget}) < ?5`
				)
				.bind(Number(daily), Math.floor(reservedAt / day), lease, reservedAt, limit)
				.run();
			if (!reserved.meta.changes) break;

			await db
				.prepare(
					`INSERT INTO topic_attempts (story_id, attempts, retry_after) VALUES (?, 1, ?)
    ON CONFLICT(story_id) DO UPDATE SET attempts = attempts + 1, retry_after = excluded.retry_after`
				)
				.bind(item.id, Date.now() + 30 * minute)
				.run();
			try {
				const classification = await labelStory(state, key, async (inputTokens) =>
					db
						.prepare('UPDATE topic_runs SET input_tokens = input_tokens + ? WHERE id = 1')
						.bind(inputTokens)
						.run()
				);
				await db.batch([
					db
						.prepare(
							`INSERT INTO story_topics (story_id, title, hostname, vocabulary, topics, kind, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(story_id) DO UPDATE SET
      title = excluded.title, hostname = excluded.hostname, vocabulary = excluded.vocabulary,
      topics = excluded.topics, kind = excluded.kind, updated_at = excluded.updated_at`
						)
						.bind(
							item.id,
							state.title,
							state.hostname,
							topicVersion,
							JSON.stringify(classification.topics),
							classification.kind,
							Date.now()
						),
					db.prepare('DELETE FROM topic_attempts WHERE story_id = ?').bind(item.id),
					db.prepare('UPDATE topic_runs SET labeled = labeled + 1 WHERE id = 1')
				]);
			} catch (error) {
				console.warn('Jev classification failed', {
					status: error instanceof JevError ? error.status : 'transport'
				});
				if (!(error instanceof JevError) || [401, 403, 429, 529].includes(error.status)) {
					await db
						.prepare('UPDATE topic_runs SET pause_until = ? WHERE id = 1 AND lease_until = ?')
						.bind(
							Date.now() +
								(error instanceof JevError && [401, 403].includes(error.status) ? 60 : 10) * minute,
							lease
						)
						.run();
					break;
				}
			}
		}
		await db
			.prepare(
				`DELETE FROM story_topics WHERE story_id IN (
   SELECT story_id FROM story_topics ORDER BY updated_at DESC LIMIT -1 OFFSET 1000
  )`
			)
			.run();
	} finally {
		await db
			.prepare('UPDATE topic_runs SET lease_until = 0 WHERE id = 1 AND lease_until = ?')
			.bind(lease)
			.run();
	}
}

export default { scheduled: (_controller: unknown, env: Env) => ingest(env) };
