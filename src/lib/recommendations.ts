import { domain, type Item } from './hn';
import { topicIds, validTopics, type StoryTopics, type TopicPreference } from './story-topics';

export type FeedMode = 'hn' | 'personal';
export type Vote = 'more' | 'less';
type Story = Pick<Item, 'id' | 'title' | 'url'> & { savedAt?: number };
type Feedback = Story & { vote: Vote; promotedAtVote?: boolean };
export type Profile = {
	mode: FeedMode;
	feedback: Feedback[];
	preferences?: Record<string, TopicPreference>;
	topicHistory?: StoryTopics;
	clearedAt?: number;
};

export const profileKey = 'whn-recommendations-v1';
export const candidateLimit = 100;
const maxRecords = 1000;
const maxChars = 200_000;

export function newProfile(): Profile {
	return { mode: 'hn', feedback: [] };
}

export function readProfile(): Profile {
	const raw = localStorage.getItem(profileKey);
	if (raw === null) return newProfile();
	if (raw.length > maxChars) throw new Error('Invalid recommendation profile');
	const profile = JSON.parse(raw) as Profile;
	if (
		!profile ||
		!['hn', 'personal'].includes(profile.mode) ||
		!Array.isArray(profile.feedback) ||
		profile.feedback.length > maxRecords ||
		!profile.feedback.every(
			(entry) =>
				entry &&
				Number.isSafeInteger(entry.id) &&
				entry.id > 0 &&
				['more', 'less'].includes(entry.vote) &&
				(entry.promotedAtVote === undefined || typeof entry.promotedAtVote === 'boolean') &&
				typeof entry.title === 'string' &&
				(entry.url === undefined || typeof entry.url === 'string')
		) ||
		new Set(profile.feedback.map(({ id }) => id)).size !== profile.feedback.length
	)
		throw new Error('Invalid recommendation profile');
	const preferences = Object.fromEntries(
		Object.entries(profile.preferences ?? {}).filter(
			([id, value]) => topicIds.has(id) && (value === 'follow' || value === 'lower')
		)
	);
	const topicHistory = Object.fromEntries(
		Object.entries(profile.topicHistory ?? {})
			.slice(0, maxRecords)
			.filter(([id]) => /^[1-9]\d*$/.test(id))
			.map(([id, value]) => [id, validTopics(value)])
	);
	const clearedAt = Number.isFinite(profile.clearedAt) ? profile.clearedAt : undefined;
	return { mode: profile.mode, feedback: profile.feedback, preferences, topicHistory, clearedAt };
}

export function writeProfile(profile: Profile) {
	const feedback = profile.feedback.slice(0, maxRecords);
	let history = Object.entries(profile.topicHistory ?? {}).slice(0, maxRecords);
	let next = { ...profile, feedback, topicHistory: Object.fromEntries(history) };
	let raw = JSON.stringify(next);
	while (raw.length > maxChars && (next.feedback.length || history.length)) {
		history = history.slice(0, Math.floor(history.length * 0.9));
		next = {
			...next,
			feedback: next.feedback.slice(0, Math.floor(next.feedback.length * 0.9)),
			topicHistory: Object.fromEntries(history)
		};
		raw = JSON.stringify(next);
	}
	localStorage.setItem(profileKey, raw);
	return next;
}

export function clearPersonalization(profile: Profile): Profile {
	return { mode: profile.mode, feedback: [], clearedAt: Date.now() };
}

export function activeBookmarks(profile: Profile, saved: Story[]) {
	const less = new Set(profile.feedback.filter(({ vote }) => vote === 'less').map(({ id }) => id));
	return saved
		.filter(
			({ id, savedAt }) =>
				!less.has(id) && (!profile.clearedAt || (savedAt ?? 0) > profile.clearedAt)
		)
		.slice(0, maxRecords);
}

export function rememberStoryTopics(profile: Profile, saved: Story[], catalog: StoryTopics) {
	const storyIds = new Set(
		[...profile.feedback, ...activeBookmarks(profile, saved)].map(({ id }) => id)
	);
	return Object.fromEntries(
		[...storyIds].slice(0, maxRecords).flatMap((id) => {
			const labels = catalog[id] ?? profile.topicHistory?.[id];
			return labels?.length ? [[id, labels]] : [];
		})
	);
}

export function personalTopics(profile: Profile, saved: Story[], catalog: StoryTopics) {
	const weights = new Map<string, number>();
	for (const [stories, weight] of [
		[activeBookmarks(profile, saved), 1],
		[profile.feedback.filter(({ vote }) => vote === 'more'), 2],
		[profile.feedback.filter(({ vote }) => vote === 'less'), -2]
	] as const) {
		for (const { id } of stories)
			for (const topic of catalog[id] ?? profile.topicHistory?.[id] ?? [])
				weights.set(topic, (weights.get(topic) ?? 0) + weight);
	}
	return weights;
}

export function recordVote(
	profile: Profile,
	{ id, title, url }: Story,
	vote: Vote,
	promotedAtVote?: boolean
) {
	const previous = profile.feedback.find((entry) => entry.id === id);
	const feedback = profile.feedback.filter((entry) => entry.id !== id);
	if (previous?.vote !== vote)
		feedback.unshift({
			id,
			title: (title ?? '').slice(0, 300),
			url: url?.slice(0, 1024),
			vote,
			promotedAtVote
		});
	return { ...profile, feedback };
}

function features(story: Story) {
	const words = new Set((story.title ?? '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
	for (const word of ['the', 'and', 'for', 'from', 'with', 'this', 'that', 'how', 'what', 'why'])
		words.delete(word);
	const host = domain(story.url);
	if (host) words.add(`host:${host}`);
	return words;
}

export function rankStories(
	ids: number[],
	items: Item[],
	profile: Profile,
	saved: Story[],
	catalog: StoryTopics = {}
) {
	const matches: Record<number, string> = {};
	const weights = new Map<string, number>();
	const votes = new Map(profile.feedback.map((item) => [item.id, item]));
	const bookmarks = activeBookmarks(profile, saved);
	const bookmarksById = new Map(bookmarks.map((item) => [item.id, item]));
	const evidence = [
		...profile.feedback.map((item) => ({ item, weight: item.vote === 'more' ? 2 : -2 })),
		...bookmarks.map((item) => ({ item, weight: 1 }))
	];
	for (const { item, weight } of evidence) {
		for (const key of features(item)) weights.set(key, (weights.get(key) ?? 0) + weight);
	}
	const learned = personalTopics(profile, saved, catalog);
	const preferences = profile.preferences ?? {};
	const candidates = ids.slice(0, candidateLimit);
	const topicScoring =
		(learned.size > 0 || Object.keys(preferences).length > 0) &&
		candidates.some((id) => catalog[id]?.length);
	if (!weights.size && !topicScoring) return { ids, matches };
	const byId = new Map(items.map((item) => [item.id, item]));
	const scored = candidates.map((id, index) => {
		const item = byId.get(id);
		const keys = item ? features(item) : new Set<string>();
		const vote = votes.get(id);
		const bookmark = bookmarksById.get(id);
		const voteWeight = vote?.vote === 'more' ? 2 : vote?.vote === 'less' ? -2 : 0;
		const voteKeys = vote ? features(vote) : new Set<string>();
		const bookmarkKeys = bookmark ? features(bookmark) : new Set<string>();
		let affinity = 0;
		let positive = '';
		let negative = '';
		let bestPositive = 0;
		let bestNegative = 0;
		for (const key of keys) {
			const own = topicScoring
				? (voteKeys.has(key) ? voteWeight : 0) + Number(bookmarkKeys.has(key))
				: 0;
			const weight = (weights.get(key) ?? 0) - own;
			affinity += weight;
			if (weight > bestPositive) {
				positive = key;
				bestPositive = weight;
			}
			if (weight < bestNegative) {
				negative = key;
				bestNegative = weight;
			}
		}
		const hasVote = [...voteKeys].some((key) => keys.has(key));
		const hasBookmark = [...bookmarkKeys].some((key) => keys.has(key));
		const lexical = affinity / Math.max(1, keys.size);
		const direct = topicScoring ? 0.15 * ((hasVote ? voteWeight : 0) + Number(hasBookmark)) : 0;
		let topicScore = 0;
		if (topicScoring) {
			let positiveTopic = '';
			let negativeTopic = '';
			let strongestPositive = 0;
			let strongestNegative = 0;
			const counted = new Set<string>();
			const ownTopics = new Set(catalog[id] ?? profile.topicHistory?.[id] ?? []);
			for (const topic of catalog[id] ?? []) {
				const parent = topic.split('/')[0];
				const preferenceKey = preferences[topic] ? topic : parent;
				const preference = preferences[preferenceKey];
				const learnedKey = learned.has(topic) ? topic : parent;
				const key = preference ? preferenceKey : learnedKey;
				if (counted.has(key)) continue;
				const own = ownTopics.has(learnedKey) ? voteWeight + Number(!!bookmark) : 0;
				const value = (learned.get(learnedKey) ?? 0) - own;
				const weight = preference
					? preference === 'follow'
						? 5
						: -5
					: Math.max(-3, Math.min(3, value));
				if (!weight) continue;
				counted.add(key);
				topicScore += weight;
				if (weight > strongestPositive) {
					strongestPositive = weight;
					positiveTopic = key;
				}
				if (weight < strongestNegative) {
					strongestNegative = weight;
					negativeTopic = key;
				}
			}
			topicScore /= Math.max(1, counted.size);
			if (positiveTopic && topicScore > 0 && topicScore > bestPositive / Math.max(1, keys.size))
				positive = `topic:${positiveTopic}`;
			if (negativeTopic && topicScore < 0 && topicScore < bestNegative / Math.max(1, keys.size))
				negative = `topic:${negativeTopic}`;
		}
		return {
			id,
			index,
			affinity: (topicScoring ? Math.max(-3, Math.min(3, lexical)) : lexical) + topicScore + direct,
			positive,
			negative,
			vote: hasVote ? vote?.vote : undefined,
			bookmarked: hasBookmark
		};
	});
	const low = Math.min(...scored.map(({ affinity }) => affinity));
	const high = Math.max(...scored.map(({ affinity }) => affinity));
	if (high <= low) return { ids, matches };
	const blend = 0.3 * Math.min(1, (high - low) / 2);
	const score = ({ affinity, index }: (typeof scored)[number]) =>
		(1 - blend) * (1 - index / (candidates.length - 1)) + blend * ((affinity - low) / (high - low));
	const ordered = scored.sort((a, b) => score(b) - score(a) || a.index - b.index);
	for (const [position, entry] of ordered.entries()) {
		const movement = entry.index - position;
		if (movement > 0 && entry.affinity > 0) {
			const match =
				entry.vote === 'more'
					? entry.bookmarked
						? 'feedback:more-and-saved'
						: 'feedback:more'
					: entry.bookmarked
						? 'bookmark:saved'
						: entry.positive;
			if (match) matches[entry.id] = `+${match.slice(0, 256)}`;
		}
		if (movement < 0 && entry.affinity < 0) {
			const match = entry.vote === 'less' ? 'feedback:less' : entry.negative;
			if (match) matches[entry.id] = `-${match.slice(0, 256)}`;
		}
	}
	return { ids: [...ordered.map(({ id }) => id), ...ids.slice(candidateLimit)], matches };
}

export function resumeOrder(ids: number[], previous: number[]) {
	const prefix = ids.slice(0, candidateLimit);
	const eligible = new Set(prefix);
	const retained = previous.filter((id) => eligible.has(id));
	const known = new Set(retained);
	let next = 0;
	return [
		...prefix.map((id) => (known.has(id) ? retained[next++] : id)),
		...ids.slice(candidateLimit)
	];
}
