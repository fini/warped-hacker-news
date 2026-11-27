<script lang="ts">
	import { age, domain, safeUrl, type Item } from '#lib/hn';
	import { topicLabel } from '#lib/story-topics';
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import SaveStory from './SaveStory.svelte';
	let {
		item,
		rank,
		feedback,
		insight,
		topics = [],
		topicControl
	}: {
		item: Item;
		rank: number;
		feedback?: Snippet<[Item]>;
		insight?: { movement: number; match: string; saved: boolean };
		topics?: string[];
		topicControl?: Snippet<[string]>;
	} = $props();
	let insightOpen = $state(false);
	let topicsOpen = $state(false);
	const movedUp = $derived((insight?.movement ?? 0) > 0);
	const places = $derived(Math.abs(insight?.movement ?? 0));
	const insightId = $derived(`story-insight-${item.id}`);
	const extraTopicsId = $derived(`story-topics-${item.id}`);
	const orderedTopics = $derived(
		[...topics].sort((a, b) => Number(b.includes('/')) - Number(a.includes('/')))
	);
	const visibleTopics = $derived(
		orderedTopics
			.filter((topic) => !orderedTopics.some((other) => other.startsWith(`${topic}/`)))
			.slice(0, 2)
	);
	const extraTopics = $derived(orderedTopics.filter((topic) => !visibleTopics.includes(topic)));
	const source = $derived(domain(item.url));
	const commentCount = $derived(item.descendants ?? 0);
	const commentLabel = $derived(`${commentCount} comments on ${item.title ?? 'Untitled'}`);
</script>

{#snippet topicItem(topic: string)}
	<li>
		{#if topicControl}{@render topicControl(topic)}{:else}<span title={topicLabel(topic)}
				>{topicLabel(topic)}</span
			>{/if}
	</li>
{/snippet}

<article class="story-row" id={`story-${item.id}`}>
	<span class="story-rank">{String(rank).padStart(2, '0')}</span>
	<div class="story-content" class:has-insight={!!insight}>
		<div class="story-heading">
			<h2><a href={safeUrl(item.url) ?? `/item/${item.id}`}>{item.title ?? 'Untitled'}</a></h2>
			{#if source}<span class="story-domain">{source} <Icon name="external" size={11} /></span>{/if}
		</div>
		<div class="story-meta">
			<span class="points">{item.score ?? 0} points</span><span class="meta-dot">·</span
			>{#if item.by}<a href={`/user/${item.by}`}>{item.by}</a><span class="meta-dot">·</span>{/if}<a
				href={`/item/${item.id}`}>{age(item.time)}</a
			>
			<span class="meta-dot compact-meta" aria-hidden="true">·</span>
			<a class="compact-meta" href={`/item/${item.id}`} aria-label={commentLabel}>
				{commentCount}
				{commentCount === 1 ? 'comment' : 'comments'}
			</a>
			{#if source}
				<span class="meta-dot compact-meta" aria-hidden="true">·</span>
				<span class="compact-meta">{source}</span>
			{/if}
			<SaveStory {item} />
			{@render feedback?.(item)}
			{#if insight}
				<button
					class="story-insight-button"
					class:promoted={movedUp}
					type="button"
					aria-label={`Why this story moved ${movedUp ? 'up' : 'down'}`}
					aria-controls={insightId}
					aria-expanded={insightOpen}
					title={insightOpen ? 'Hide explanation' : 'Why this story moved'}
					onclick={() => (insightOpen = !insightOpen)}
				>
					<Icon name={movedUp ? 'bulb-lit' : 'bulb'} size={16} />
				</button>
			{/if}
		</div>
		{#if visibleTopics.length}
			<div class="story-topic-strip">
				<ul class="story-topics" aria-label="Story topics">
					{#each visibleTopics as topic (topic)}{@render topicItem(topic)}{/each}
				</ul>
				{#if extraTopics.length}
					<button
						type="button"
						class="story-topics-toggle"
						aria-expanded={topicsOpen}
						aria-controls={extraTopicsId}
						aria-label={topicsOpen
							? 'Hide additional topics'
							: `Show ${extraTopics.length} more ${extraTopics.length === 1 ? 'topic' : 'topics'}`}
						onclick={() => (topicsOpen = !topicsOpen)}
						>{topicsOpen ? '−' : `+${extraTopics.length}`}</button
					>
				{/if}
			</div>
			{#if extraTopics.length}
				<ul
					id={extraTopicsId}
					class="story-topics story-topics-extra"
					aria-label="Additional story topics"
					hidden={!topicsOpen}
				>
					{#each extraTopics as topic (topic)}{@render topicItem(topic)}{/each}
				</ul>
			{/if}
		{/if}
		{#if insight}
			{@const match = insight.match}
			<p id={insightId} class="story-insight-copy" hidden={!insightOpen}>
				<strong
					>Moved {movedUp ? 'up' : 'down'} {places} {places === 1 ? 'place' : 'places'}.</strong
				>
				{#if match === 'feedback:more-and-saved'}
					You marked this story <b>More like this</b> and saved it. Both counted toward its ranking.
				{:else if match === 'feedback:more' || match === 'feedback:less'}
					You marked this story <b
						>{match === 'feedback:more' ? 'More like this' : 'Less like this'}</b
					>.
					{#if match === 'feedback:less' && insight.saved}You also saved it. Your vote takes
						priority.{/if}
				{:else if match === 'bookmark:saved'}
					You saved this story.
				{:else if match.startsWith('topic:')}
					The topic <b>{topicLabel(match.slice(6))}</b>
					{movedUp ? 'matched your interests.' : 'matched a topic you prefer to see less often.'}
				{:else}
					{match.startsWith('host:') ? 'The domain' : 'The title word'}
					<b>{match.replace(/^host:/, '')}</b>
					{movedUp ? 'matched a preference.' : 'matched feedback to show fewer stories like this.'}
				{/if}
			</p>
		{/if}
	</div>
	<a class="comment-count" href={`/item/${item.id}`} aria-label={commentLabel}
		><strong>{commentCount}</strong><span>comments</span></a
	>
</article>
