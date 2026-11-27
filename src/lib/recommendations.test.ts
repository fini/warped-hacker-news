import { describe, expect, it } from 'vitest';
import {
	activeBookmarks,
	newProfile,
	rankStories,
	recordVote,
	resumeOrder
} from './recommendations';

const ids = Array.from({ length: 120 }, (_, index) => index + 1);
const stories = ids.map((id) => ({ id, title: id > 15 && id <= 35 ? 'Databases' : 'Physics' }));
const saved = { id: 500, title: 'Databases' };

describe('local ranking', () => {
	it('preserves HN order without matched evidence', () => {
		expect(rankStories(ids, stories, newProfile(), [])).toEqual({ ids, matches: {} });
		expect(rankStories(ids, stories, newProfile(), [{ ...saved, title: 'Gardening' }])).toEqual({
			ids,
			matches: {}
		});
	});

	it('promotes matches while preserving ties, all IDs, and the tail', () => {
		const { ids: ordered, matches } = rankStories(ids, stories, newProfile(), [saved]);
		expect(ordered[0]).toBe(16);
		expect(matches[16]).toBe('+databases');
		expect(ordered.indexOf(17)).toBeGreaterThan(ordered.indexOf(16));
		expect(ordered.slice(100)).toEqual(ids.slice(100));
		expect([...ordered].sort((a, b) => a - b)).toEqual(ids);
	});

	it('honors negative feedback over a bookmark and undo restores the bookmark signal', () => {
		const negative = recordVote(newProfile(), saved, 'less');
		const { ids: ordered, matches } = rankStories(ids, stories, negative, [saved]);
		expect(ordered[0]).toBe(1);
		expect(ordered.indexOf(16)).toBeGreaterThan(15);
		expect(matches[16]).toBe('-databases');
		const undone = recordVote(negative, saved, 'less');
		expect(undone.feedback).toEqual([]);
		expect(rankStories(ids, stories, undone, [saved]).ids[0]).toBe(16);
		expect(rankStories(ids, stories, undone, []).ids).toBe(ids);
	});

	it('combines explicit approval and a bookmark as two positive signals', () => {
		const target = stories[15];
		const bothLiked = recordVote(recordVote(newProfile(), stories[0], 'more'), target, 'more');
		expect(rankStories(ids, stories, bothLiked, []).ids).toEqual(ids);
		const ranked = rankStories(ids, stories, bothLiked, [target]);
		expect(ranked.ids[0]).toBe(target.id);
		expect(ranked.matches[target.id]).toBe('+feedback:more-and-saved');
	});

	it('keeps the relative order of surviving stories when resuming', () => {
		expect(resumeOrder([6, 1, 3, 4, 5], [4, 2, 3, 1, 5])).toEqual([6, 4, 3, 1, 5]);
	});

	it('uses topics from rated stories to lift an unrated story with a different title', () => {
		const related = { id: 21, title: 'Inside a query planner' };
		const voted = { id: 26, title: 'Persistent storage engines' };
		const items = stories.map((item) =>
			item.id === related.id ? related : item.id === voted.id ? voted : item
		);
		const profile = recordVote(newProfile(), voted, 'more');
		const labels = { 21: ['infra/db'], 26: ['infra/db'] };
		const ranked = rankStories(ids, items, profile, [], labels);
		expect(ranked.ids[0]).toBe(21);
		expect(ranked.matches[21]).toBe('+topic:infra/db');
		const corrected = rankStories(
			ids,
			items,
			{ ...profile, preferences: { 'infra/db': 'lower' } },
			[],
			labels
		);
		expect(corrected.ids.indexOf(21)).toBeGreaterThan(20);
	});

	it('ignores pre-reset bookmarks as signals without deleting them', () => {
		const bookmarks = [
			{ ...saved, savedAt: 99 },
			{ ...saved, id: 501, savedAt: 101 }
		];
		expect(activeBookmarks({ ...newProfile(), clearedAt: 100 }, bookmarks)).toEqual([bookmarks[1]]);
		expect(bookmarks).toHaveLength(2);
	});

	it('counts a muted parent once and lets other relevant topics outweigh it', () => {
		const preferences = { ai: 'follow', science: 'follow' } as const;
		const profile = { ...newProfile(), preferences };
		const labels = { 1: ['infra'], 2: ['science'], 16: ['infra', 'ai', 'science'] };
		const unmuted = rankStories(ids, stories, profile, [], labels);
		const mutedProfile = { ...profile, preferences: { ...preferences, infra: 'lower' as const } };
		const muted = rankStories(ids, stories, mutedProfile, [], labels);
		const withSubtags = rankStories(ids, stories, mutedProfile, [], {
			...labels,
			16: ['infra/db', 'infra', 'infra/cloud', 'ai', 'science']
		});

		expect(muted.ids.indexOf(16)).toBeGreaterThan(unmuted.ids.indexOf(16));
		expect(muted.ids.indexOf(16)).toBeLessThan(ids.indexOf(16));
		expect(muted.matches[16]).toBe('+topic:ai');
		expect(muted.matches[1]).toBe('-topic:infra');
		expect(withSubtags).toEqual(muted);
		expect([...muted.ids].sort((a, b) => a - b)).toEqual(ids);
	});
});
