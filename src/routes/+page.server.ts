import { loadFeed } from '#lib/server/feed';
import { RECOMMENDATIONS_ENABLED, STORY_TOPICS_ENABLED } from '$app/env/private';

export const load: import('./$types').PageServerLoad = async ({ url, fetch }) => ({
	...(await loadFeed('top', url, fetch)),
	recommendationsEnabled: RECOMMENDATIONS_ENABLED && !url.searchParams.has('page'),
	topicsEnabled: STORY_TOPICS_ENABLED
});
