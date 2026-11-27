import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	RECOMMENDATIONS_ENABLED: { schema: (value) => value === 'true' },
	STORY_TOPICS_ENABLED: { schema: (value) => value === 'true' },
	ANALYTICS_ENABLED: { schema: (value) => value === 'true' },
	GA4_MEASUREMENT_ID: { schema: (value) => value },
	GA4_API_SECRET: { schema: (value) => value }
});
