import { describe, expect, it } from 'vitest';
import { newProfile, rankStories, recordVote, resumeOrder } from './recommendations';

const ids = Array.from({ length: 120 }, (_, index) => index + 1);
const stories = ids.map((id) => ({ id, title: id > 25 ? 'Databases' : 'Physics' }));
const saved = { id: 500, title: 'Databases' };

describe('local ranking', () => {
	it('preserves HN order without matched evidence', () => {
		expect(rankStories(ids, stories, newProfile(), [])).toBe(ids);
		expect(rankStories(ids, stories, newProfile(), [{ ...saved, title: 'Gardening' }])).toBe(ids);
	});

	it('promotes matches while preserving ties, all IDs, and the tail', () => {
		const ordered = rankStories(ids, stories, { ...newProfile(), strength: 'strong' }, [saved]);
		expect(ordered[0]).toBe(26);
		expect(ordered.indexOf(27)).toBeGreaterThan(ordered.indexOf(26));
		expect(ordered.slice(100)).toEqual(ids.slice(100));
		expect([...ordered].sort((a, b) => a - b)).toEqual(ids);
	});

	it('honors negative feedback over a bookmark and undo restores the bookmark signal', () => {
		const profile = { ...newProfile(), strength: 'strong' } as const;
		const negative = recordVote(profile, saved, 'less');
		const ordered = rankStories(ids, stories, negative, [saved]);
		expect(ordered[0]).toBe(1);
		expect(ordered.indexOf(26)).toBeGreaterThan(ordered.indexOf(25));
		const undone = recordVote(negative, saved, 'less');
		expect(undone.feedback).toEqual([]);
		expect(rankStories(ids, stories, undone, [saved])[0]).toBe(26);
		expect(rankStories(ids, stories, undone, [])).toBe(ids);
	});

	it('keeps the relative order of surviving stories when resuming', () => {
		expect(resumeOrder([6, 1, 3, 4, 5], [4, 2, 3, 1, 5])).toEqual([6, 4, 3, 1, 5]);
	});
});
