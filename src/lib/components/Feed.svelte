<script lang="ts">
	import { siteTitle } from '#lib/branding';
	import { trackAnalytics } from '#lib/analytics';
	import { navigating, page } from '$app/state';
	import { afterNavigate, beforeNavigate, replaceState, snapshot } from '$app/navigation';
	import { onMount, untrack, tick } from 'svelte';
	import type { Feed, Item } from '#lib/hn';
	import { savedStories } from '#lib/saved';
	import {
		candidateLimit,
		activeBookmarks,
		clearPersonalization,
		personalTopics,
		rankStories,
		readProfile,
		recordVote,
		rememberStoryTopics,
		resumeOrder,
		writeProfile,
		type FeedMode,
		type Profile,
		type Vote
	} from '#lib/recommendations';
	import { topicLabel, validTopics, type StoryTopics, type TopicCatalog } from '#lib/story-topics';
	import {
		feedPath,
		recentPosition,
		refreshAfter,
		rememberPosition,
		type ReadingPosition
	} from '#lib/reading-position';
	import StoryRow from './StoryRow.svelte';
	import FeedInsights from './FeedInsights.svelte';
	import FeedTopics from './FeedTopics.svelte';
	import TopicControl from './TopicControl.svelte';
	import Icon from './Icon.svelte';

	type Batch = {
		items: Item[];
		ids: number[];
		failed: number;
		start: number;
		end: number;
		anchorId?: number;
	};
	let {
		data
	}: {
		data: Batch & {
			feed: { id: Feed; name: string; description: string };
			page: number;
			failure: string;
			recommendationsEnabled?: boolean;
			topicsEnabled?: boolean;
		};
	} = $props();

	let stories = $state<Item[]>(untrack(() => data.items));
	let ids = $state<number[]>(untrack(() => data.ids));
	let order = $state<number[] | undefined>();
	let matches = $state<Record<number, string>>({});
	const displayIds = $derived(order ?? ids);
	const displayRanks = $derived(
		new Map(order?.slice(0, candidateLimit).map((id, index) => [id, index + 1]))
	);
	let profile = $state<Profile>();
	let catalog = $state<TopicCatalog>();
	let topicStatus = $state<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
	let topicRequest: Promise<StoryTopics> | undefined;
	let topicsLoadedAt = 0;
	let mode = $state<FeedMode>('hn');
	let personalizationPanel = $state<'customize' | 'insights'>();
	const panelId = $props.id();
	let restored = false;
	let appliedEpoch = 0;
	let initialized = false;
	let entryReady = $state(false);
	let browserReload = false;
	let tuningMessage = $state('');
	const votes = $derived(new Map(profile?.feedback.map(({ id, vote }) => [id, vote])));
	const savedIds = $derived(new Set($savedStories.stories.map(({ id }) => id)));
	const publicTopics = $derived(catalog?.stories ?? {});
	const topicWeights = $derived(
		profile
			? personalTopics(profile, $savedStories.stories, publicTopics)
			: new Map<string, number>()
	);
	const bookmarks = $derived(profile ? activeBookmarks(profile, $savedStories.stories).length : 0);
	const promotionVotes = $derived({
		more:
			profile?.feedback.filter((entry) => entry.promotedAtVote && entry.vote === 'more').length ??
			0,
		less:
			profile?.feedback.filter((entry) => entry.promotedAtVote && entry.vote === 'less').length ?? 0
	});
	const candidates = $derived(ids.slice(0, candidateLimit));
	const availableTopics = $derived([
		...new Set(candidates.flatMap((id) => publicTopics[id] ?? []))
	]);
	const coverage = $derived({
		classified: candidates.filter((id) => Object.hasOwn(publicTopics, id)).length,
		tagged: candidates.filter((id) => publicTopics[id]?.length).length,
		candidates: candidates.length
	});
	const statistics = $derived.by(() => {
		const changes = candidates.map((id, index) => index + 1 - (displayRanks.get(id) ?? index + 1));
		const up = changes.filter((change) => change > 0).length;
		const down = changes.filter((change) => change < 0).length;
		return {
			up,
			down,
			average:
				up + down ? changes.reduce((sum, change) => sum + Math.abs(change), 0) / (up + down) : 0
		};
	});
	let first = $state(untrack(() => data.start));
	let cursor = $state(untrack(() => data.end));
	let feedFailure = $state(untrack(() => data.failure));
	let initialFailed = $state(untrack(() => data.failed));
	let pending = $state<'refresh' | 'earlier' | 'more' | ''>('');
	let failedAction = $state<typeof pending>('');
	let failure = $state('');
	let retryRefresh: (() => Promise<void>) | undefined;
	let message = $state('');
	let newAbove = $state<number[]>([]);
	const pullThreshold = 48;
	let pull = $state(0);
	let pullTop = $state(0);
	let pullRefreshing = $state(false);
	const pullReady = $derived(pull >= pullThreshold);
	let section: HTMLElement;
	const ranks = $derived(new Map(ids.map((id, index) => [id, index + 1])));
	const life = new AbortController();
	let active = $state(false);
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let hiddenAt = 0;
	let lastRequest = 0;

	snapshot({
		id: untrack(() => `feed-${data.feed.id}-${data.page}`),
		capture: () => ({
			stories,
			ids,
			first,
			cursor,
			feedFailure,
			initialFailed,
			newAbove,
			order,
			insights: matches,
			personalizationEpoch: appliedEpoch,
			mode
		}),
		restore: (saved) => {
			if (
				saved.mode === 'personal' &&
				(!data.recommendationsEnabled ||
					(active && !profile) ||
					profile?.mode === 'hn' ||
					(profile && (profile.clearedAt ?? 0) !== (saved.personalizationEpoch ?? 0)))
			)
				return;
			restored = true;
			appliedEpoch = saved.personalizationEpoch ?? 0;
			({ stories, ids, first, cursor, feedFailure, initialFailed, newAbove } = saved);
			order = saved.order;
			matches = saved.insights ?? {};
			mode = saved.mode ?? 'hn';
		}
	});

	function headerBottom() {
		return document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
	}

	function readingPosition(): ReadingPosition {
		const header = headerBottom();
		const row =
			scrollY > 24
				? [...section.querySelectorAll<HTMLElement>('.story-row')].find((el) => {
						const box = el.getBoundingClientRect();
						return box.bottom > header && box.top < innerHeight;
					})
				: undefined;
		const index = row ? stories.findIndex(({ id }) => `story-${id}` === row.id) : -1;
		const anchors =
			index < 0
				? []
				: [
						stories[index].id,
						...stories.slice(index + 1, index + 11).map(({ id }) => id),
						...stories
							.slice(Math.max(0, index - 10), index)
							.reverse()
							.map(({ id }) => id)
					];
		return {
			feed: data.feed.id,
			at: Date.now(),
			anchors,
			offset: row ? row.getBoundingClientRect().top - header : 0,
			ids: [...ids],
			displayPrefix: mode === 'personal' ? displayIds.slice(0, candidateLimit) : undefined,
			insights: mode === 'personal' ? matches : undefined,
			personalizationEpoch: mode === 'personal' ? appliedEpoch : undefined
		};
	}

	function savePosition() {
		if (!active || pending === 'refresh' || page.url.searchParams.has('launch') || !ids.length)
			return;
		rememberPosition(readingPosition());
	}

	function placeStory(id: number, offset: number) {
		const row = document.getElementById(`story-${id}`);
		if (row) {
			const y = scrollY + row.getBoundingClientRect().top - headerBottom() - offset;
			scrollTo({ top: Math.max(0, y), behavior: 'instant' });
		}
	}

	function requestOptions() {
		return {
			cache: 'no-store' as const,
			signal: AbortSignal.any([life.signal, AbortSignal.timeout(45000)])
		};
	}

	async function fetchFeed(anchors: number[], pageNumber: number) {
		const query = new URLSearchParams({ page: String(pageNumber) });
		if (anchors.length) query.set('anchors', anchors.join(','));
		const response = await fetch(`/api/feed/${data.feed.id}?${query}`, requestOptions());
		if (!response.ok) throw new Error('unavailable');
		return (await response.json()) as Batch;
	}

	async function fetchStories(ids: number[]) {
		const response = await fetch(`/api/stories?ids=${ids.join(',')}`, requestOptions());
		if (!response.ok) throw new Error('unavailable');
		return (await response.json()) as { items: Item[]; failed: number };
	}

	function loadTopics(): Promise<StoryTopics> {
		const ttl = (catalog?.pilot.attempted ?? 0) < 100 ? 30_000 : 120_000;
		if (!data.topicsEnabled || Date.now() - topicsLoadedAt < ttl)
			return Promise.resolve(publicTopics);
		if (topicRequest) return topicRequest;
		topicStatus = 'loading';
		topicRequest = (async () => {
			try {
				const response = await fetch('/api/recommendations/topics', {
					signal: AbortSignal.any([life.signal, AbortSignal.timeout(4500)])
				});
				if (!response.ok) throw new Error('unavailable');
				const result = (await response.json()) as TopicCatalog;
				catalog = {
					...result,
					stories: Object.fromEntries(
						Object.entries(result.stories).map(([id, tags]) => [id, validTopics(tags)])
					)
				};
				topicsLoadedAt = Date.now();
				topicStatus = 'ready';
			} catch {
				topicStatus = 'unavailable';
			} finally {
				topicRequest = undefined;
			}
			return publicTopics;
		})();
		return topicRequest;
	}

	async function personalize(batch: Batch, settings: Profile, previous?: ReadingPosition) {
		const items = new Map(batch.items.map((item) => [item.id, item]));
		const checked = new Set(batch.ids.slice(batch.start, batch.end));
		async function fill(targets: number[]) {
			const missing = targets.filter((id) => !checked.has(id));
			for (let start = 0; start < missing.length; start += 30) {
				const chunk = missing.slice(start, start + 30);
				const result = await fetchStories(chunk);
				if (result.failed) throw new Error('incomplete');
				for (const id of chunk) checked.add(id);
				for (const item of result.items) items.set(item.id, item);
			}
		}
		let nextOrder = batch.ids;
		let nextMatches: Record<number, string> = {};
		const saved = $savedStories.stories;
		const topics = await loadTopics();
		if (
			previous?.displayPrefix?.length &&
			previous.insights !== undefined &&
			(previous.personalizationEpoch ?? 0) === (settings.clearedAt ?? 0)
		) {
			nextOrder = resumeOrder(batch.ids, previous.displayPrefix);
			nextMatches = previous.insights;
		} else if (
			settings.feedback.length ||
			activeBookmarks(settings, saved).length ||
			Object.keys(settings.preferences ?? {}).length
		) {
			await fill(batch.ids.slice(0, candidateLimit));
			const ranked = rankStories(batch.ids, [...items.values()], settings, saved, topics);
			nextOrder = ranked.ids;
			nextMatches = ranked.matches;
		}
		const anchorIndex = batch.anchorId ? nextOrder.indexOf(batch.anchorId) : -1;
		const start = anchorIndex < 0 ? batch.start : Math.max(0, anchorIndex - 10);
		const end = Math.min(start + 30, nextOrder.length);
		const visible = nextOrder.slice(start, end);
		await fill(visible);
		return {
			order: nextOrder,
			matches: nextMatches,
			start,
			end,
			items: visible.flatMap((id) => items.get(id) ?? [])
		};
	}

	function editProfile(edit: (current: Profile) => Profile, success: string) {
		try {
			profile = writeProfile(edit(readProfile()));
			tuningMessage = success;
			return true;
		} catch {
			tuningMessage = 'Couldn’t save your preference on this device.';
			return false;
		}
	}

	function cycleTopic(id: string) {
		if (
			editProfile((current) => {
				const preferences = { ...current.preferences };
				if (preferences[id] === 'lower') delete preferences[id];
				else preferences[id] = preferences[id] === 'follow' ? 'lower' : 'follow';
				return { ...current, preferences };
			}, '')
		) {
			const preference = profile?.preferences?.[id];
			const name = topicLabel(id);
			const change =
				preference === 'follow'
					? `Following ${name}.`
					: preference === 'lower'
						? `Muted ${name}.`
						: `Reset ${name} to neutral.`;
			tuningMessage = `${change} Refresh to apply.`;
		}
	}

	function resetPersonalization() {
		if (editProfile(clearPersonalization, 'Personalization cleared on this device.')) {
			matches = {};
			void refresh(readingPosition());
		}
	}

	function voteOn(item: Item, vote: Vote) {
		const upstream = ranks.get(item.id) ?? 0;
		const promoted = (displayRanks.get(item.id) ?? upstream) < upstream;
		editProfile(
			(current) => recordVote(current, item, vote, promoted),
			votes.get(item.id) === vote
				? 'Feedback removed. The order updates on your next refresh.'
				: 'Feedback saved. The order updates on your next refresh.'
		);
	}

	function storyInsight(id: number) {
		if (mode !== 'personal' || !profile) return;
		const hnRank = ranks.get(id) ?? 0;
		const movement = hnRank - (displayRanks.get(id) ?? hnRank);
		const record = matches[id];
		if (movement && record?.startsWith(movement > 0 ? '+' : '-'))
			return { movement, match: record.slice(1), saved: savedIds.has(id) };
	}

	async function refresh(
		position?: ReadingPosition,
		jump = false,
		launch = false,
		options: { mode?: FeedMode; initial?: boolean; foreground?: boolean } = {}
	) {
		if (pending) return;
		pending = 'refresh';
		retryRefresh = () => refresh(position, jump, launch, options);
		failedAction = '';
		failure = '';
		message = '';
		lastRequest = Date.now();
		try {
			const anchors = position?.anchors ?? [];
			const pageNumber = jump || launch || anchors.length ? 1 : data.page;
			let batch: Batch = options.initial ? data : await fetchFeed(anchors, pageNumber);
			if (anchors.length && !batch.anchorId && batch.start > 0 && !batch.failed)
				batch = await fetchFeed([], 1);
			if (batch.failed) throw new Error('incomplete');
			if (!active || (options.initial && restored)) return;
			const previousIds = new Set(position?.ids ?? ids);
			const priorNew = new Set(newAbove);
			let anchorId = batch.anchorId;
			if (!launch && !jump && !options.initial) {
				const current = readingPosition();
				const currentAnchor = current.anchors[0];
				if (
					currentAnchor &&
					currentAnchor !== position?.anchors[0] &&
					!batch.items.some((item) => item.id === currentAnchor)
				) {
					failedAction = 'refresh';
					failure = 'You moved while the feed was refreshing. Refresh again when you’re ready.';
					retryRefresh = () => refresh(readingPosition());
					return;
				}
				if (currentAnchor && batch.items.some((item) => item.id === currentAnchor)) {
					anchorId = currentAnchor;
					position = current;
				}
			}
			const anchorIndex = anchorId ? batch.ids.indexOf(anchorId) : 0;
			const arrivals = batch.ids
				.slice(0, anchorIndex)
				.filter((id) => !previousIds.has(id) || priorNew.has(id));
			const nextMode = options.mode ?? mode;
			if (nextMode === 'personal' && options.foreground && position?.anchors.length) {
				newAbove = arrivals;
				return;
			}
			const jumpToNew = nextMode === 'personal' && jump && !options.mode;
			if (jumpToNew) anchorId = newAbove.find((id) => batch.ids.includes(id));
			const viewAnchor = !launch && !jump ? readingPosition().anchors[0] : undefined;
			const settings =
				profile && (nextMode === 'personal' || options.mode) ? readProfile() : undefined;
			const next =
				nextMode === 'personal' && settings
					? await personalize({ ...batch, anchorId }, settings, launch ? position : undefined)
					: undefined;
			if (!active || (options.initial && restored)) return;
			if (next && !launch && !jump) {
				const current = readingPosition();
				if (current.anchors[0] !== viewAnchor) {
					failedAction = 'refresh';
					failure = 'You moved while the feed was refreshing. Refresh again when you’re ready.';
					retryRefresh = () => refresh(readingPosition());
					return;
				}
				if (current.anchors.length) position = current;
			}
			if (options.mode && settings) profile = writeProfile({ ...settings, mode: options.mode });
			if (next && profile && catalog) {
				const current = readProfile();
				const topicHistory = rememberStoryTopics(current, $savedStories.stories, publicTopics);
				if (JSON.stringify(current.topicHistory ?? {}) !== JSON.stringify(topicHistory)) {
					try {
						profile = writeProfile({ ...current, topicHistory });
					} catch {
						/* Ranking can still use the current labels. */
					}
				}
			}
			mode = settings ? nextMode : 'hn';
			if (mode === 'hn') personalizationPanel = undefined;
			appliedEpoch = settings?.clearedAt ?? 0;
			newAbove = arrivals;
			stories = next?.items ?? batch.items;
			ids = batch.ids;
			order = next?.order;
			matches = next?.matches ?? {};
			first = next?.start ?? batch.start;
			cursor = next?.end ?? batch.end;
			initialFailed = 0;
			feedFailure = '';
			message = 'Feed refreshed.';
			if (!launch && !jump && !options.initial) trackAnalytics('feed_refresh');
			await tick();
			if (!active) return;
			if (anchorId && (position || jumpToNew)) {
				const offset = position?.offset ?? 0;
				placeStory(anchorId, offset);
				// The sticky header can collapse after the first scroll changes its height.
				await new Promise<void>((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
				);
				await Promise.allSettled(
					(document.querySelector('.brand-row')?.getAnimations() ?? []).map(
						(animation) => animation.finished
					)
				);
				if (active) placeStory(anchorId, offset);
			} else if (jump || launch || anchors.length) {
				scrollTo({ top: 0, behavior: 'instant' });
			}
		} catch {
			failedAction = 'refresh';
			failure = 'Couldn’t refresh the feed. Try again.';
		} finally {
			pending = '';
			if (active && !failure) savePosition();
		}
	}

	async function loadBatch(event: MouseEvent, earlier = false) {
		const start = earlier ? Math.max(0, first - 30) : cursor;
		const end = earlier ? first : Math.min(displayIds.length, cursor + 30);
		if (pending || start >= end) return;
		const action = earlier ? 'earlier' : 'more';
		pending = action;
		failedAction = '';
		failure = '';
		message = '';
		try {
			const result = await fetchStories(displayIds.slice(start, end));
			if (!active) return;
			const existing = new Map(stories.map((item) => [item.id, item]));
			const added = result.items.filter((item) => !existing.has(item.id));
			for (const item of result.items) existing.set(item.id, item);
			const scroll = window.scrollY;
			const position = earlier ? readingPosition() : null;
			stories = displayIds.flatMap((id) => existing.get(id) ?? []);
			if (result.failed) {
				failedAction = action;
				failure = 'Some stories couldn’t be loaded. Retry to finish this batch.';
			} else if (earlier) first = start;
			else cursor = end;
			if (added.length) trackAnalytics('stories_load', action);
			message = `Added ${added.length} ${added.length === 1 ? 'story' : 'stories'}.`;
			await tick();
			if (!active) return;
			if (position?.anchors[0]) placeStory(position.anchors[0], position.offset);
			else window.scrollTo({ top: scroll, behavior: 'instant' });
			if (event.detail === 0 && added.length)
				document
					.querySelector<HTMLElement>(`#story-${added[0].id} h2 a`)
					?.focus({ preventScroll: true });
		} catch {
			failedAction = action;
			failure = earlier
				? 'Couldn’t load earlier stories. Please try again.'
				: 'Couldn’t load more stories. Please try again.';
		} finally {
			pending = '';
		}
	}

	beforeNavigate(({ to }) => {
		if (!to?.url.searchParams.has('launch')) savePosition();
	});
	afterNavigate(({ type }) => {
		if (entryReady) return;
		const entry = performance.getEntriesByType('navigation')[0] as
			PerformanceNavigationTiming | undefined;
		browserReload = type === 'enter' && entry?.type === 'reload';
		// The router applies the saved snapshot after the navigation callback.
		void tick().then(() => {
			entryReady = true;
		});
	});
	$effect(() => {
		if (!active || !entryReady || navigating.to) return;
		const launching = page.url.searchParams.get('launch') === '1';
		untrack(() => {
			if (!launching) {
				if (!initialized && mode === 'personal' && !feedFailure) {
					if (restored && browserReload) void refresh(readingPosition());
					else if (!restored) void refresh(undefined, false, false, { initial: true });
				}
				initialized = true;
				return;
			}
			const saved = recentPosition();
			if (saved && page.url.pathname !== feedPath(saved.feed)) return;
			initialized = true;
			const url = new URL(page.url.href);
			url.searchParams.delete('launch');
			replaceState(url, page.state);
			if (saved?.anchors.length) void refresh(saved, false, true);
			else if (mode === 'personal' && !feedFailure)
				void refresh(undefined, false, false, { initial: true });
		});
	});

	onMount(() => {
		if (data.recommendationsEnabled) {
			try {
				profile = readProfile();
				if (restored && mode === 'personal' && (profile.clearedAt ?? 0) !== appliedEpoch) {
					restored = false;
					order = undefined;
					matches = {};
					newAbove = [];
					({
						items: stories,
						ids,
						start: first,
						end: cursor,
						failure: feedFailure,
						failed: initialFailed
					} = data);
				}
				if (!restored) mode = profile.mode;
			} catch {
				tuningMessage = 'Personalized order is unavailable because the profile couldn’t be read.';
				if (mode === 'personal') {
					mode = 'hn';
					order = undefined;
					({ items: stories, ids, start: first, end: cursor } = data);
				}
			}
		}
		active = true;
		void loadTopics();
		const onScroll = () => {
			if (!saveTimer)
				saveTimer = setTimeout(() => {
					saveTimer = undefined;
					savePosition();
				}, 500);
		};
		const visibility = () => {
			if (document.hidden) {
				hiddenAt = Date.now();
				savePosition();
			} else if (hiddenAt && Date.now() - Math.max(hiddenAt, lastRequest) >= refreshAfter) {
				void refresh(readingPosition(), false, false, { foreground: true });
			}
		};
		let touch: { x: number; y: number } | undefined;
		const touchStart = (event: TouchEvent) => {
			if (
				event.touches.length === 1 &&
				scrollY <= 0 &&
				!pending &&
				!document.querySelector('dialog[open]') &&
				!(event.target as Element)?.closest?.('a, summary, button, input, select, textarea')
			) {
				touch = { x: event.touches[0].clientX, y: event.touches[0].clientY };
				pullTop = headerBottom();
			} else resetPull();
		};
		const touchMove = (event: TouchEvent) => {
			if (!touch) return;
			const finger = event.touches[0];
			if (event.touches.length !== 1 || scrollY > 0) return resetPull();
			const y = finger.clientY - touch.y;
			if (y < -5 || Math.abs(finger.clientX - touch.x) > Math.max(12, y)) return resetPull();
			if (y <= 8) {
				pull = 0;
				return;
			}
			if (event.cancelable) event.preventDefault();
			const distance = y * 0.55;
			pull =
				distance <= pullThreshold
					? distance
					: Math.min(72, pullThreshold + (distance - pullThreshold) * 0.4);
		};
		function resetPull() {
			touch = undefined;
			pull = 0;
		}
		const touchEnd = () => {
			const ready = pullReady && !pending;
			resetPull();
			if (!ready) return;
			pullRefreshing = true;
			void refresh().finally(() => (pullRefreshing = false));
		};
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('pagehide', savePosition);
		document.addEventListener('visibilitychange', visibility);
		window.addEventListener('touchstart', touchStart, { passive: true });
		window.addEventListener('touchmove', touchMove, { passive: false });
		window.addEventListener('touchend', touchEnd);
		window.addEventListener('touchcancel', resetPull);
		return () => {
			active = false;
			life.abort();
			clearTimeout(saveTimer);
			window.removeEventListener('scroll', onScroll);
			window.removeEventListener('pagehide', savePosition);
			document.removeEventListener('visibilitychange', visibility);
			window.removeEventListener('touchstart', touchStart);
			window.removeEventListener('touchmove', touchMove);
			window.removeEventListener('touchend', touchEnd);
			window.removeEventListener('touchcancel', resetPull);
		};
	});
</script>

<svelte:head><title>{data.feed.name} stories — {siteTitle}</title></svelte:head>
<section class="feed-intro">
	<div>
		<span class="eyebrow"><span class="status-dot"></span> A signal worth following</span>
		<h1>
			{data.feed.id === 'top'
				? 'Stay curious.'
				: data.feed.name === 'New'
					? 'Just landed.'
					: data.feed.name === 'Best'
						? 'Worth your time.'
						: data.feed.name === 'Ask HN'
							? 'Ask anything.'
							: data.feed.name === 'Show HN'
								? 'Made by humans.'
								: 'What’s next?'}
		</h1>
		<p>{data.feed.description}</p>
	</div>
	<div class="intro-aside">
		<Icon name="spark" size={28} /><span>Ideas travel.<br />Follow the interesting ones.</span>
	</div>
</section>
<section
	bind:this={section}
	class="feed-section"
	data-refreshable
	aria-busy={!!pending}
	aria-label={`${data.feed.name} stories`}
>
	<div class="list-heading">
		<h2>{data.feed.name === 'Top' ? 'The front page' : data.feed.name}</h2>
		<div class="feed-actions">
			<span>{stories.length} of {ids.length} stories</span>
			<button
				class="feed-refresh"
				type="button"
				disabled={!active || !!pending}
				onclick={() => (failedAction === 'refresh' ? retryRefresh?.() : refresh(readingPosition()))}
			>
				<Icon name="refresh" size={15} />{pending === 'refresh'
					? 'Refreshing…'
					: failedAction === 'refresh'
						? 'Retry refresh'
						: 'Refresh'}
			</button>
		</div>
	</div>
	{#if active && data.recommendationsEnabled && !feedFailure}
		<div class="recommendation-controls">
			<div class="recommendation-options" role="group" aria-label="Feed order">
				<button
					type="button"
					aria-pressed={mode === 'hn'}
					disabled={!profile || !!pending}
					onclick={() => mode !== 'hn' && refresh(undefined, true, false, { mode: 'hn' })}
					>HN order</button
				>
				<button
					type="button"
					aria-pressed={mode === 'personal'}
					disabled={!profile || !!pending}
					onclick={() =>
						mode !== 'personal' && refresh(undefined, true, false, { mode: 'personal' })}
					>For you</button
				>
			</div>
			{#if profile && mode === 'personal'}
				<div class="recommendation-actions" role="group" aria-label="Personalization">
					<button
						id={`${panelId}-customize-button`}
						class="recommendation-customize"
						type="button"
						aria-expanded={personalizationPanel === 'customize'}
						aria-controls={`${panelId}-customize`}
						onclick={() =>
							(personalizationPanel =
								personalizationPanel === 'customize' ? undefined : 'customize')}
						><Icon name="sliders" size={16} /> Customize</button
					>
					<button
						id={`${panelId}-insights-button`}
						type="button"
						aria-expanded={personalizationPanel === 'insights'}
						aria-controls={`${panelId}-insights`}
						onclick={() =>
							(personalizationPanel = personalizationPanel === 'insights' ? undefined : 'insights')}
						>Insights</button
					>
				</div>
				<section
					id={`${panelId}-customize`}
					class="recommendation-panel feed-topics-panel"
					aria-labelledby={`${panelId}-customize-button`}
					hidden={personalizationPanel !== 'customize'}
				>
					{#if personalizationPanel === 'customize'}<FeedTopics
							weights={topicWeights}
							preferences={profile.preferences ?? {}}
							{availableTopics}
							busy={!!pending}
							onTopicCycle={cycleTopic}
							onClear={resetPersonalization}
						/>{/if}
				</section>
				<section
					id={`${panelId}-insights`}
					class="recommendation-panel"
					aria-labelledby={`${panelId}-insights-button`}
					hidden={personalizationPanel !== 'insights'}
				>
					{#if personalizationPanel === 'insights'}<FeedInsights
							{coverage}
							{statistics}
							feedback={profile.feedback.length}
							{bookmarks}
							{promotionVotes}
							pilot={catalog?.pilot}
							{topicStatus}
						/>{/if}
				</section>
			{/if}
			<p class="recommendation-status" role="status">{tuningMessage}</p>
		</div>
	{/if}
	{#if pending === 'refresh' || failedAction === 'refresh' || message === 'Feed refreshed.'}
		<p class="feed-feedback" role="status">
			{pending === 'refresh' ? 'Refreshing feed…' : failure || message}
		</p>
	{/if}
	{#if feedFailure}<div class="notice failure" role="alert">
			<h2>A little turbulence.</h2>
			<p>{feedFailure}</p>
			<a class="primary" href={page.url.pathname + page.url.search} data-sveltekit-reload
				>Try again <Icon name="arrow" /></a
			>
		</div>{:else}
		{#if initialFailed}<p class="notice" role="status">
				Some stories couldn’t be loaded. <a
					href={page.url.pathname + page.url.search}
					data-sveltekit-reload>Retry loading stories</a
				>
			</p>{/if}
		{#if first > 0 && stories.length}
			<div class="earlier-stories">
				<button
					class="secondary"
					disabled={!active || !!pending}
					onclick={(event) => loadBatch(event, true)}
				>
					{pending === 'earlier'
						? 'Loading earlier stories…'
						: failedAction === 'earlier'
							? 'Retry earlier stories'
							: 'Earlier stories'}
				</button>
				{#if failedAction === 'earlier'}<p class="inline-error" role="status">{failure}</p>{/if}
			</div>
		{/if}
		{#each stories as item (item.id)}<StoryRow
				{item}
				rank={ranks.get(item.id) ?? 0}
				feedback={mode === 'personal' && profile ? storyFeedback : undefined}
				insight={storyInsight(item.id)}
				topics={publicTopics[item.id]}
				topicControl={mode === 'personal' && profile ? storyTopicControl : undefined}
			/>{:else}<div class="notice">
				<h2>You’ve reached the quiet part.</h2>
				<p>
					No stories here. <a href={data.feed.id === 'top' ? '/' : `/${data.feed.id}`}
						>Back to the latest stories</a
					>
				</p>
			</div>{/each}
	{/if}
	<div class="load-more" aria-busy={pending === 'more'}>
		<span
			>{feedFailure
				? 'Try loading the feed again.'
				: cursor < ids.length
					? 'Curiosity doesn’t stop here.'
					: 'You’re all caught up.'}</span
		>
		{#if cursor < ids.length}
			<button class="primary" onclick={(event) => loadBatch(event)} disabled={!active || !!pending}>
				{pending === 'more'
					? 'Loading stories…'
					: failedAction === 'more'
						? 'Retry stories'
						: 'More stories'}
				<Icon name="arrow" />
			</button>
		{/if}
		<p class="load-feedback" role="status">
			{failedAction === 'more' ? failure : message === 'Feed refreshed.' ? '' : message}
		</p>
	</div>
</section>

{#snippet storyTopicControl(id: string)}
	<TopicControl
		{id}
		hashtag
		preference={profile?.preferences?.[id]}
		disabled={!!pending}
		onCycle={cycleTopic}
	/>
{/snippet}

{#snippet storyFeedback(item: Item)}
	<span
		class="story-tuning"
		role="group"
		aria-label={`Recommendations for ${item.title ?? 'story'}`}
	>
		{#each ['more', 'less'] as const as vote (vote)}
			{@const label = vote === 'more' ? 'More like this' : 'Less like this'}
			<button
				class="story-feedback"
				type="button"
				aria-label={label}
				title={label}
				aria-pressed={votes.get(item.id) === vote}
				disabled={!!pending}
				onclick={() => voteOn(item, vote)}
				><Icon name={vote === 'more' ? 'thumb-up' : 'thumb-down'} size={16} /></button
			>
		{/each}
	</span>
{/snippet}

{#if newAbove.length}
	<div class="reader-notice">
		<button
			class="primary"
			type="button"
			disabled={!active || !!pending}
			onclick={() => refresh(undefined, true)}
		>
			↑ New stories above
		</button>
	</div>
{/if}
{#if pull > 0 || pullRefreshing}
	<div
		class="pull-refresh"
		data-phase={pullRefreshing ? 'refreshing' : pullReady ? 'ready' : 'pulling'}
		style:--pull-top={`${pullTop}px`}
		style:--pull-offset={`${pullRefreshing ? 13 : pull * 0.36}px`}
		style:--pull-angle={`${Math.min(1, pull / pullThreshold) * 240 - 140}deg`}
		aria-hidden="true"
	>
		<span class="pull-refresh-icon"><Icon name="refresh" size={18} /></span>
		<span
			>{pullRefreshing ? 'Refreshing…' : pullReady ? 'Release to refresh' : 'Pull to refresh'}</span
		>
	</div>
{/if}
