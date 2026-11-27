<script lang="ts">
	import { topicLabel, type TopicPreference } from '#lib/story-topics';
	import Icon from './Icon.svelte';

	let {
		id,
		preference,
		weight,
		disabled,
		onCycle
	}: {
		id: string;
		preference?: TopicPreference;
		weight?: number;
		disabled: boolean;
		onCycle: (id: string) => void;
	} = $props();

	const label = $derived(topicLabel(id));
	const state = $derived(
		preference === 'follow' ? 'Following' : preference === 'lower' ? 'Muted' : 'Neutral'
	);
	const action = $derived(
		preference === 'follow' ? 'Mute' : preference === 'lower' ? 'Reset' : 'Follow'
	);
	const signal = $derived(weight ? ` · Learned score ${weight > 0 ? '+' : ''}${weight}` : '');
</script>

<button
	type="button"
	class="topic-control"
	{disabled}
	data-interest={preference}
	class:learned-negative={!preference && (weight ?? 0) < 0}
	aria-label={`${label}: ${state}`}
	title={`${action} ${label}${signal}`}
	onclick={() => onCycle(id)}
>
	<span>{label}</span>
	<span class="topic-indicator" aria-hidden="true">
		{#if preference}<Icon
				name={preference === 'follow' ? 'thumb-up' : 'thumb-down'}
				size={14}
			/>{/if}
	</span>
</button>
