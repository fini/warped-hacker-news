import { broadTopicIds, jevModel, taxonomy } from '../../src/lib/story-topics';

type Question =
	| { type: 'noul'; instructions: string }
	| { type: 'choice'; instructions: string; criteria: Record<string, string> };
type Answer = { type?: unknown; noul?: unknown; choice?: unknown };

const kinds = {
	launch: 'A project or product announcement',
	tutorial: 'A guide or tutorial',
	deepdive: 'A detailed technical explanation or research paper',
	news: 'Reporting on an event',
	opinion: 'An opinion or personal essay',
	discussion: 'A question or discussion prompt',
	other: 'None of these'
};

export class JevError extends Error {
	constructor(readonly status: number) {
		super('Jev request failed');
	}
}

function accepted(answers: Record<string, Answer>, id: string, threshold: number) {
	const answer = answers[id];
	if (
		answer?.type !== 'noul' ||
		typeof answer.noul !== 'number' ||
		!Number.isFinite(answer.noul) ||
		answer.noul < 0 ||
		answer.noul > 1
	)
		throw new JevError(502);
	return answer.noul >= threshold;
}

export async function labelStory(
	state: { title: string; hostname: string },
	key: string,
	recordUsage: (inputTokens: number) => Promise<unknown>,
	fetcher = fetch
) {
	async function ask(questions: Record<string, Question>) {
		const response = await fetcher('https://api.typesafe.ai/v1/systemone', {
			method: 'POST',
			headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({ model: jevModel, state, questions }),
			redirect: 'manual',
			signal: AbortSignal.timeout(10_000)
		});
		if (!response.ok) throw new JevError(response.status);
		const result = (await response.json()) as {
			model?: string;
			answers?: Record<string, Answer>;
			usage?: { input_tokens?: number };
		} | null;
		const input = result?.usage?.input_tokens;
		if (typeof input === 'number' && Number.isSafeInteger(input) && input >= 0)
			await recordUsage(input);
		if (result?.model !== jevModel || !result.answers || typeof result.answers !== 'object')
			throw new JevError(502);
		return result.answers;
	}

	const questions: Record<string, Question> = {
		kind: {
			type: 'choice',
			instructions: 'What kind of Hacker News story does this headline describe?',
			criteria: kinds
		}
	};
	for (const id of broadTopicIds)
		questions[id] = {
			type: 'noul',
			instructions: `Is this story primarily about ${taxonomy[id].d}?`
		};

	const first = await ask(questions);
	const broad = broadTopicIds
		.filter((id) => accepted(first, id, 0.4))
		.sort((a, b) => Number(first[b].noul) - Number(first[a].noul))
		.slice(0, 3);
	const rawKind = first.kind?.choice;
	const kind =
		first.kind?.type === 'choice' && typeof rawKind === 'string' && Object.hasOwn(kinds, rawKind)
			? rawKind
			: 'other';
	if (!broad.length) return { topics: [], kind };

	const subtopics: Record<string, Question> = {};
	for (const id of broad)
		for (const [child, description] of Object.entries(taxonomy[id].sub))
			subtopics[`${id}/${child}`] = {
				type: 'noul',
				instructions: `Is the headline specifically about ${description}?`
			};
	const second = await ask(subtopics);
	const specific = Object.keys(subtopics)
		.filter((id) => accepted(second, id, 0.5))
		.sort((a, b) => Number(second[b].noul) - Number(second[a].noul))
		.slice(0, 6);
	return { topics: [...broad, ...specific], kind };
}
