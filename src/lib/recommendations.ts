import { domain, type Item } from './hn';

export type FeedMode = 'hn' | 'personal';
export type Strength = 'light' | 'strong';
export type Vote = 'more' | 'less';
type Story = Pick<Item, 'id' | 'title' | 'url'>;
type Feedback = Story & { vote: Vote };
export type Profile = { mode: FeedMode; strength: Strength; feedback: Feedback[] };

export const profileKey = 'whn-recommendations-v1';
export const candidateLimit = 100;
const maxRecords = 1000;
const maxChars = 200_000;

export function newProfile(): Profile {
	return { mode: 'hn', strength: 'light', feedback: [] };
}

export function readProfile(): Profile {
	const raw = localStorage.getItem(profileKey);
	if (raw === null) return newProfile();
	if (raw.length > maxChars) throw new Error('Invalid recommendation profile');
	const profile = JSON.parse(raw) as Profile;
	if (
		!profile ||
		!['hn', 'personal'].includes(profile.mode) ||
		!['light', 'strong'].includes(profile.strength) ||
		!Array.isArray(profile.feedback) ||
		profile.feedback.length > maxRecords ||
		!profile.feedback.every(
			(entry) =>
				entry &&
				Number.isSafeInteger(entry.id) &&
				entry.id > 0 &&
				['more', 'less'].includes(entry.vote) &&
				typeof entry.title === 'string' &&
				(entry.url === undefined || typeof entry.url === 'string')
		) ||
		new Set(profile.feedback.map(({ id }) => id)).size !== profile.feedback.length
	)
		throw new Error('Invalid recommendation profile');
	return profile;
}

export function writeProfile(profile: Profile) {
	const feedback = profile.feedback.slice(0, maxRecords);
	let next = { ...profile, feedback };
	let raw = JSON.stringify(next);
	while (raw.length > maxChars && next.feedback.length) {
		next = { ...next, feedback: next.feedback.slice(0, Math.floor(next.feedback.length * 0.9)) };
		raw = JSON.stringify(next);
	}
	localStorage.setItem(profileKey, raw);
	return next;
}

export function recordVote(profile: Profile, { id, title, url }: Story, vote: Vote) {
	const previous = profile.feedback.find((entry) => entry.id === id);
	const feedback = profile.feedback.filter((entry) => entry.id !== id);
	if (previous?.vote !== vote)
		feedback.unshift({ id, title: (title ?? '').slice(0, 300), url: url?.slice(0, 1024), vote });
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

export function rankStories(ids: number[], items: Item[], profile: Profile, saved: Story[]) {
	const weights = new Map<string, number>();
	const explicit = new Set(profile.feedback.map(({ id }) => id));
	const evidence = [
		...profile.feedback.map((item) => ({ item, weight: item.vote === 'more' ? 2 : -2 })),
		...saved
			.filter(({ id }) => !explicit.has(id))
			.slice(0, maxRecords)
			.map((item) => ({ item, weight: 1 }))
	];
	for (const { item, weight } of evidence) {
		for (const key of features(item)) weights.set(key, (weights.get(key) ?? 0) + weight);
	}
	if (!weights.size) return ids;
	const candidates = ids.slice(0, candidateLimit);
	const byId = new Map(items.map((item) => [item.id, item]));
	const scored = candidates.map((id, index) => {
		const item = byId.get(id);
		const keys = item ? features(item) : new Set<string>();
		let affinity = 0;
		for (const key of keys) affinity += weights.get(key) ?? 0;
		return { id, index, affinity: affinity / Math.max(1, keys.size) };
	});
	const low = Math.min(...scored.map(({ affinity }) => affinity));
	const high = Math.max(...scored.map(({ affinity }) => affinity));
	if (high <= low) return ids;
	const blend = (profile.strength === 'strong' ? 0.6 : 0.3) * Math.min(1, (high - low) / 2);
	const score = ({ affinity, index }: (typeof scored)[number]) =>
		(1 - blend) * (1 - index / (candidates.length - 1)) + blend * ((affinity - low) / (high - low));
	return [
		...scored.sort((a, b) => score(b) - score(a) || a.index - b.index).map(({ id }) => id),
		...ids.slice(candidateLimit)
	];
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
