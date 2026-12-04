<script lang="ts">
	import type { TopicCatalog } from '#lib/story-topics';

	let {
		coverage,
		statistics,
		feedback,
		bookmarks,
		promotionVotes,
		pilot,
		topicStatus
	}: {
		coverage: { classified: number; tagged: number; candidates: number };
		statistics: { up: number; down: number; average: number };
		feedback: number;
		bookmarks: number;
		promotionVotes: { more: number; less: number };
		pilot?: TopicCatalog['pilot'];
		topicStatus: 'idle' | 'loading' | 'ready' | 'unavailable';
	} = $props();

	const cost = $derived(
		pilot ? ((pilot.inputTokens * pilot.pricePerMillion) / 1_000_000).toFixed(4) : ''
	);
</script>

<details class="feed-insights">
	<summary>Feed insights</summary>
	<div class="recommendation-panel">
		<section aria-labelledby="ranking-stats-title">
			<h3 id="ranking-stats-title">Ranking activity</h3>
			<dl class="feed-insight-stats">
				<div>
					<dt>Feedback</dt>
					<dd>{feedback}</dd>
				</div>
				<div>
					<dt>Saved signals</dt>
					<dd>{bookmarks}</dd>
				</div>
				<div>
					<dt>Tagged candidates</dt>
					<dd>{coverage.tagged} / {coverage.candidates}</dd>
				</div>
				<div>
					<dt>Moved up</dt>
					<dd>{statistics.up}</dd>
				</div>
				<div>
					<dt>Moved down</dt>
					<dd>{statistics.down}</dd>
				</div>
				<div>
					<dt>Average move</dt>
					<dd>{statistics.average.toFixed(1)} places</dd>
				</div>
				<div>
					<dt>Promoted story votes</dt>
					<dd>{promotionVotes.more} up · {promotionVotes.less} down</dd>
				</div>
			</dl>
			<p>
				Activity compares your current For you order with HN order. Feedback, Saved stories, and
				topic preferences stay on this device.
			</p>
			{#if topicStatus === 'loading'}
				<p role="status">Loading shared topic labels…</p>
			{:else if topicStatus === 'unavailable'}
				<p>
					Shared topic labels are temporarily unavailable. Headline and domain matching still work.
				</p>
			{/if}
		</section>
		{#if pilot}
			<details>
				<summary>Jev usage</summary>
				<dl class="feed-insight-stats">
					<div>
						<dt>Model</dt>
						<dd>{pilot.model}</dd>
					</div>
					<div>
						<dt>Classified</dt>
						<dd>{pilot.labeled} / {pilot.attempted} attempted</dd>
					</div>
					<div>
						<dt>Input tokens</dt>
						<dd>{pilot.inputTokens.toLocaleString()}</dd>
					</div>
					<div>
						<dt>Estimated cost</dt>
						<dd>${cost}</dd>
					</div>
				</dl>
				<p>
					{coverage.classified} current candidates have been classified. Jev receives public headlines
					and domains.
				</p>
			</details>
		{/if}
	</div>
</details>
