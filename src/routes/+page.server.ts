import { loadFeed } from '#lib/server/feed';
import { RECOMMENDATIONS_ENABLED } from '$app/env/private';

export const load: import('./$types').PageServerLoad = async ({ url, fetch }) => ({
	...(await loadFeed('top', url, fetch)),
	recommendationsEnabled: RECOMMENDATIONS_ENABLED && !url.searchParams.has('page')
});
