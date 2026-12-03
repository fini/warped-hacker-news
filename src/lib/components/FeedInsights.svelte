<script lang="ts">
	import {
		broadTopicIds,
		topicLabel,
		type TopicCatalog,
		type TopicPreference
	} from '#lib/story-topics';
	import TopicControl from './TopicControl.svelte';

	let {
		weights,
		preferences,
		availableTopics,
		coverage,
		statistics,
		feedback,
		bookmarks,
		promotionVotes,
		pilot,
		busy,
		topicStatus,
		onTopicCycle,
		onClear
	}: {
		weights: Map<string, number>;
		preferences: Record<string, TopicPreference>;
		availableTopics: string[];
		coverage: { classified: number; tagged: number; candidates: number };
		statistics: { up: number; down: number; average: number };
		feedback: number;
		bookmarks: number;
		promotionVotes: { more: number; less: number };
		pilot?: TopicCatalog['pilot'];
		busy: boolean;
		topicStatus: 'idle' | 'loading' | 'ready' | 'unavailable';
		onTopicCycle: (id: string) => void;
		onClear: () => void;
	} = $props();

	let confirm: HTMLDialogElement;
	let showAllSignals = $state(false);
	let topicChoices = $state<string[]>([]);
	const signalLimit = 6;
	const cloud = $derived(
		[...new Set([...Object.keys(preferences), ...weights.keys()])]
			.filter((id) => preferences[id] || weights.get(id))
			.sort(
				(a, b) =>
					Math.abs(weights.get(b) ?? 0) - Math.abs(weights.get(a) ?? 0) ||
					topicLabel(a).localeCompare(topicLabel(b))
			)
	);
	const visibleSignals = $derived(showAllSignals ? cloud : cloud.slice(0, signalLimit));
	const strongestSignal = $derived(Math.max(1, Math.abs(weights.get(cloud[0]) ?? 0)));
	const cost = $derived(
		pilot ? ((pilot.inputTokens * pilot.pricePerMillion) / 1_000_000).toFixed(4) : ''
	);
</script>

<details class="feed-insights">
	<summary>Feed insights</summary>
	<div class="feed-insights-body">
		<details
			ontoggle={(event) => {
				if (event.currentTarget.open) {
					const specificTopics = [...new Set([...cloud, ...availableTopics])]
						.filter((id) => id.includes('/'))
						.sort((a, b) => topicLabel(a).localeCompare(topicLabel(b)) || a.localeCompare(b));
					topicChoices = [...broadTopicIds, ...specificTopics];
				}
			}}
		>
			<summary>Choose topics</summary>
			<div class="topic-choices" role="group" aria-label="Choose topics">
				{#each topicChoices as id (id)}
					<TopicControl
						{id}
						preference={preferences[id]}
						showNeutral
						disabled={busy}
						onCycle={onTopicCycle}
					/>
				{/each}
			</div>
		</details>
		<section aria-labelledby="personal-topics-title">
			<h3 id="personal-topics-title">Your topic signals</h3>
			{#if cloud.length}
				<p>Strongest learned signals first. Tap a topic to follow, mute, or reset it.</p>
				<ol id="topic-signal-list" class="topic-signals" aria-label="Your topic signals">
					{#each visibleSignals as id (id)}
						<li>
							<TopicControl
								{id}
								preference={preferences[id]}
								weight={weights.get(id) ?? 0}
								signalMax={strongestSignal}
								disabled={busy}
								onCycle={onTopicCycle}
							/>
						</li>
					{/each}
				</ol>
				{#if cloud.length > signalLimit}
					<button
						type="button"
						class="topic-signals-toggle"
						aria-controls="topic-signal-list"
						aria-expanded={showAllSignals}
						onclick={() => (showAllSignals = !showAllSignals)}
					>
						{showAllSignals ? 'Show fewer topics' : `Show all ${cloud.length} topics`}
					</button>
				{/if}
			{:else}
				<p>Follow a topic or give feedback on a tagged story to start seeing signals here.</p>
			{/if}
		</section>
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
		<button
			type="button"
			class="recommendation-reset"
			disabled={busy}
			aria-haspopup="dialog"
			onclick={() => confirm.showModal()}
		>
			Clear personalization
		</button>
	</div>
</details>

<dialog
	class="personalization-confirm"
	bind:this={confirm}
	aria-labelledby="clear-personalization-title"
	aria-describedby="clear-personalization-description"
>
	<h2 id="clear-personalization-title">Clear personalization?</h2>
	<p id="clear-personalization-description">
		Remove feedback and topic preferences on this device. Saved stories stay in Saved. They’ll stop
		influencing the feed until you save them again.
	</p>
	<form method="dialog">
		<button class="secondary" value="cancel" type="submit">Cancel</button>
		<button
			class="primary"
			type="button"
			onclick={() => {
				confirm.close();
				onClear();
			}}>Clear personalization</button
		>
	</form>
</dialog>
