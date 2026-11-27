declare const __BUILD__: { revision: string; builtAt: string };
declare module 'cloudflare:workers' {
	export const env: { STORY_TOPICS?: import('@cloudflare/workers-types').D1Database };
}
declare namespace App {
	interface Locals {
		accents: import('./lib/themes').Accents;
		fontSize: import('./lib/themes').FontSize;
		density: import('./lib/themes').Density;
		motion: boolean;
		theme: import('./lib/themes').Theme;
		appearance: import('./lib/themes').Appearance;
	}
}
