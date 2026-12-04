<script lang="ts">
	import { broadTopicIds, topicLabel, type TopicPreference } from '#lib/story-topics';
	import Icon from './Icon.svelte';
	import TopicControl from './TopicControl.svelte';

	let {
		weights,
		preferences,
		availableTopics,
		busy,
		onTopicCycle,
		onClear
	}: {
		weights: Map<string, number>;
		preferences: Record<string, TopicPreference>;
		availableTopics: string[];
		busy: boolean;
		onTopicCycle: (id: string) => void;
		onClear: () => void;
	} = $props();

	let confirm: HTMLDialogElement;
	let showAllSignals = $state(false);
	let open = $state(false);
	const panelId = $props.id();
	const triggerId = `${panelId}-trigger`;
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

	function toggleTopics() {
		if (!open) {
			const specificTopics = [...new Set([...cloud, ...availableTopics])]
				.filter((id) => id.includes('/'))
				.sort((a, b) => topicLabel(a).localeCompare(topicLabel(b)) || a.localeCompare(b));
			topicChoices = [...broadTopicIds, ...specificTopics];
		}
		open = !open;
	}
</script>

<button
	id={triggerId}
	class="recommendation-topics-toggle"
	type="button"
	aria-expanded={open}
	aria-controls={panelId}
	onclick={toggleTopics}
>
	<Icon name="sliders" size={16} />
	Customize your topics
</button>

<section
	id={panelId}
	class="recommendation-panel feed-topics-panel"
	aria-labelledby={triggerId}
	hidden={!open}
>
	{#if open}
		<div>
			<p>
				Tap a topic once to follow, twice to mute, and a third time to reset. Refresh the feed to
				apply your choices.
			</p>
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
		</div>
		<section aria-labelledby="personal-topics-title">
			<h3 id="personal-topics-title">Your topic signals</h3>
			{#if cloud.length}
				<p>Strongest learned signals first.</p>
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
		<button
			type="button"
			class="recommendation-reset"
			disabled={busy}
			aria-haspopup="dialog"
			onclick={() => confirm.showModal()}
		>
			Clear personalization
		</button>
	{/if}
</section>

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
