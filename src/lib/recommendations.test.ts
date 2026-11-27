import { describe, expect, it } from 'vitest';
import { newProfile, rankStories, recordVote, resumeOrder } from './recommendations';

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
});
