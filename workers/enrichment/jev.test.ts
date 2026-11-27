import { expect, it, vi } from 'vitest';
import { jevModel } from '../../src/lib/story-topics';
import { labelStory } from './jev';

it('labels using only public metadata and asks for subtags of matching topics', async () => {
	const state = { title: 'Inside a query planner', hostname: 'example.com' };
	const requests: string[][] = [];
	const fetcher: typeof fetch = async (url, options) => {
		expect(url).toBe('https://api.typesafe.ai/v1/systemone');
		expect(options?.redirect).toBe('manual');
		expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer fixture-key');
		const payload = JSON.parse(String(options?.body));
		expect(payload.state).toEqual(state);
		expect(payload.model).toBe(jevModel);
		const keys = Object.keys(payload.questions);
		requests.push(keys);
		const answers = Object.fromEntries(
			keys.map((id) => [
				id,
				id === 'kind'
					? { type: 'choice', choice: 'deepdive' }
					: { type: 'noul', noul: ['infra', 'infra/db'].includes(id) ? 0.85 : 0.1 }
			])
		);
		return Response.json({ model: jevModel, answers, usage: { input_tokens: 123 } });
	};
	const usage = vi.fn(async () => {});
	expect(await labelStory(state, 'fixture-key', usage, fetcher)).toEqual({
		topics: ['infra', 'infra/db'],
		kind: 'deepdive'
	});
	expect(requests).toHaveLength(2);
	expect(requests[1]).toContain('infra/db');
	expect(requests[1].every((id) => id.startsWith('infra/'))).toBe(true);
	expect(usage.mock.calls).toEqual([[123], [123]]);
});
