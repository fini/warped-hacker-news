<script lang="ts">
	import { topicHashtag, topicLabel, type TopicPreference } from '#lib/story-topics';
	import Icon from './Icon.svelte';

	let {
		id,
		preference,
		hashtag = false,
		showNeutral = false,
		weight,
		signalMax,
		disabled,
		onCycle
	}: {
		id: string;
		preference?: TopicPreference;
		hashtag?: boolean;
		showNeutral?: boolean;
		weight?: number;
		signalMax?: number;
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
	const signal = $derived(weight ? `${weight > 0 ? '+' : '−'}${Math.abs(weight)}` : '');
	const scoreId = $props.id();
</script>

<button
	type="button"
	class="topic-control"
	{disabled}
	data-interest={preference}
	class:topic-signal-control={signalMax !== undefined}
	aria-label={`${label}: ${state}`}
	aria-describedby={signalMax === undefined ? undefined : scoreId}
	title={`${action} ${label}`}
	onclick={() => onCycle(id)}
>
	<span>{hashtag ? topicHashtag(id) : label}</span>
	{#if signalMax !== undefined}
		<span
			class="topic-signal-meter"
			class:negative={(weight ?? 0) < 0}
			style:--topic-fill={`${(50 * Math.abs(weight ?? 0)) / signalMax}%`}
			aria-hidden="true"><span></span></span
		>
		<span class="topic-signal-number" aria-hidden="true">{signal || '·'}</span>
		<span id={scoreId} hidden>Learned score {signal || 'zero'}</span>
	{/if}
	<span class="topic-indicator" aria-hidden="true">
		{#if preference}<Icon name={preference === 'follow' ? 'thumb-up' : 'thumb-down'} size={14} />
		{:else if showNeutral}<Icon name="circle" size={14} />{/if}
	</span>
</button>
