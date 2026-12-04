import { expect, test, type Page } from '@playwright/test';

const ranked = Array.from({ length: 120 }, (_, index) => 1000 + index);
const newId = 999;
const newLimit = 30;
const story = (id: number) => ({
	id,
	title: `${id >= 1025 && id < 1080 ? 'Databases' : 'Physics'} ${id}`
});

async function feedFixtures(page: Page, getIds: () => number[]) {
	await page.route('**/api/feed/top?*', (route) => {
		const ids = getIds();
		const anchors = new URL(route.request().url()).searchParams.get('anchors')?.split(',');
		const anchorId = anchors?.map(Number).find((id) => ids.includes(id));
		const start = anchorId ? Math.max(0, ids.indexOf(anchorId) - 10) : 0;
		const end = start + newLimit;
		return route.fulfill({
			json: { ids, items: ids.slice(start, end).map(story), anchorId, start, end, failed: 0 }
		});
	});
	await page.route('**/api/stories?*', (route) => {
		const ids = new URL(route.request().url()).searchParams.get('ids')!.split(',').map(Number);
		expect(ids.length).toBeLessThanOrEqual(newLimit);
		expect(new Set(ids).size).toBe(ids.length);
		return route.fulfill({ json: { items: ids.map(story), failed: 0 } });
	});
}

test('For you is opt-in and applies feedback only on refresh; HN order is reversible', async ({
	page
}) => {
	await feedFixtures(page, () => ranked);
	await page.goto('/');
	const forYou = page.getByRole('button', { name: 'For you' });
	const hnOrder = page.getByRole('button', { name: 'HN order' });
	await expect(hnOrder).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: 'More like this' })).toHaveCount(0);
	await forYou.click();
	await expect(forYou).toHaveAttribute('aria-pressed', 'true');
	const rows = page.locator('.story-row');
	await expect(rows.first()).toHaveAttribute('id', 'story-1000');
	const vote = page.locator('#story-1025').getByRole('button', { name: 'More like this' });
	await vote.click();
	await expect(vote).toHaveAttribute('aria-pressed', 'true');
	await vote.click();
	await expect(vote).toHaveAttribute('aria-pressed', 'false');
	await vote.click();
	await expect(rows.first()).toHaveAttribute('id', 'story-1000');
	await page
		.locator('#story-1025')
		.getByRole('button', { name: /Save for later/ })
		.click();
	await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
	await page.getByRole('button', { name: 'Refresh', exact: true }).click();
	await expect(rows.first()).toHaveAttribute('id', 'story-1025');
	const bulb = rows.first().getByRole('button', { name: 'Why this story moved up' });
	const bulbOffset = () =>
		bulb.evaluate((button) => {
			const box = button.getBoundingClientRect();
			const row = button.closest('.story-row')!.getBoundingClientRect();
			return [Math.round(box.left - row.left), Math.round(box.top - row.top)];
		});
	for (const theme of ['modern', 'lcars', 'matrix', 'noir', 'modern']) {
		await page.locator('html').evaluate((root, theme) => {
			root.dataset.theme = theme;
		}, theme);
		const closedOffset = await bulbOffset();
		await expect(bulb).toHaveAttribute('aria-expanded', 'false');
		await bulb.click();
		await expect(bulb).toHaveAttribute('aria-expanded', 'true');
		await expect(rows.first().getByText(/You marked this story/)).toBeVisible();
		await expect(
			rows.first().getByText(/and saved it. Both counted toward its ranking./)
		).toBeVisible();
		expect(await bulbOffset()).toEqual(closedOffset);
		await bulb.click();
		await expect(rows.first().getByText(/You marked this story/)).toBeHidden();
	}
	const related = page.locator('#story-1026');
	await related.getByLabel('Why this story moved up').click();
	await expect(related.getByText('databases', { exact: true })).toBeVisible();
	const movedDown = page.locator('#story-1000');
	await expect(movedDown.getByLabel('Why this story moved down')).toHaveCount(0);
	await page.getByRole('button', { name: 'More stories' }).click();
	await expect(rows).toHaveCount(60);
	const displayed = await rows.evaluateAll((items) => items.map((item) => item.id));
	expect(new Set(displayed).size).toBe(60);
	await page.getByRole('link', { name: 'Saved', exact: true }).click();
	await expect(page).toHaveURL(/\/saved$/);
	await page.goBack();
	await expect(forYou).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
	await expect(rows).toHaveCount(60);
	await expect(rows.first()).toHaveAttribute('id', 'story-1025');
	await page.route('**/api/stories?*', (route) => route.fulfill({ status: 503 }), { times: 1 });
	await page.getByRole('button', { name: 'Refresh', exact: true }).click();
	await expect(page.getByText('Couldn’t refresh the feed. Try again.')).toBeVisible();
	await expect(rows).toHaveCount(60);
	await page.getByRole('button', { name: 'Customize', exact: true }).click();
	await page.getByRole('button', { name: 'Clear personalization', exact: true }).click();
	const confirm = page.getByRole('dialog', { name: 'Clear personalization?' });
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(
		page.locator('#story-1025').getByRole('button', { name: 'More like this' })
	).toHaveAttribute('aria-pressed', 'true');
	await page.getByRole('button', { name: 'Clear personalization', exact: true }).click();
	await confirm.getByRole('button', { name: 'Clear personalization' }).click();
	await expect(
		page.locator('#story-1025').getByRole('button', { name: 'More like this' })
	).toHaveAttribute('aria-pressed', 'false');
	await expect(
		page.locator('#story-1025').getByRole('button', { name: /Remove from Saved/ })
	).toHaveAttribute('aria-pressed', 'true');
	await hnOrder.click();
	await expect(hnOrder).toHaveAttribute('aria-pressed', 'true');
	await expect(rows.first()).toHaveAttribute('id', 'story-1000');
	await page.goto('/?page=2');
	await expect(forYou).toHaveCount(0);
});

test('topic labels connect different headlines and readers can edit their topic cloud', async ({
	page
}) => {
	await feedFixtures(page, () => ranked);
	await page.addInitScript(() =>
		localStorage.setItem(
			'whn-recommendations-v1',
			JSON.stringify({
				mode: 'hn',
				feedback: [],
				preferences: {
					gamedev: 'follow',
					science: 'follow',
					data: 'follow',
					security: 'follow',
					business: 'follow',
					culture: 'follow'
				}
			})
		)
	);
	await page.route('**/api/recommendations/topics', (route) =>
		route.fulfill({
			json: {
				stories: {
					1020: ['infra', 'infra/db', 'policy', 'policy/eu', 'society'],
					1021: ['hardware', 'hardware/gpu', 'dev', 'dev/verification'],
					1022: ['ai', 'ai/inference', 'infra', 'infra/datacenters'],
					1025: ['infra', 'infra/db']
				},
				pilot: {
					model: 'jev-1.14.0',
					attempted: 2,
					labeled: 2,
					inputTokens: 1000,
					pricePerMillion: 0.042
				}
			}
		})
	);
	await page.goto('/');
	await page.getByRole('button', { name: 'For you', exact: true }).click();
	const source = page.locator('#story-1025');
	await expect(source.getByRole('list', { name: 'Story topics' })).toContainText('#databases');
	await expect(page.locator('#story-1021').getByRole('listitem')).toHaveText([
		'#gpu',
		'#formal_verification',
		'#hardware',
		'#software_development'
	]);
	await expect(page.locator('#story-1022').getByRole('listitem')).toHaveText([
		'#ai_inference',
		'#data_centers',
		'#ai_and_machine_learning',
		'#infrastructure'
	]);
	await source.getByRole('button', { name: 'More like this' }).click();
	await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
	await page.getByRole('button', { name: 'Refresh', exact: true }).click();
	const related = page.locator('#story-1020');
	await expect(page.locator('.story-row').first()).toHaveAttribute('id', 'story-1020');
	await related.getByRole('button', { name: 'Why this story moved up' }).click();
	await expect(related.locator('.story-insight-copy')).toContainText('The topic');
	const storyTags = related.getByRole('list', { name: 'Story topics' });
	await expect(storyTags.getByRole('listitem')).toHaveText([
		'#databases',
		'#eu_policy',
		'#infrastructure',
		'#law_and_policy',
		'#society'
	]);
	await expect(storyTags).toHaveCSS('flex-wrap', 'wrap');
	const labelLines = await storyTags
		.locator('.topic-control > span:first-child')
		.evaluateAll((labels) =>
			labels.map((label) => {
				const range = document.createRange();
				range.selectNodeContents(label);
				return range.getClientRects().length;
			})
		);
	expect(labelLines).toEqual([1, 1, 1, 1, 1]);
	await storyTags.getByRole('button', { name: 'Databases: Neutral' }).click();
	await expect(storyTags.getByRole('button', { name: 'Databases: Following' })).toBeVisible();
	const personalization = page.getByRole('group', { name: 'Personalization' });
	const customize = personalization.getByRole('button', { name: 'Customize', exact: true });
	const insights = personalization.getByRole('button', { name: 'Insights', exact: true });
	await expect(customize).toHaveAttribute('aria-expanded', 'false');
	await customize.focus();
	await customize.press('Enter');
	await expect(customize).toHaveAttribute('aria-expanded', 'true');
	await expect(page.getByRole('heading', { name: 'Ranking activity' })).toBeHidden();
	const cloud = page.getByRole('list', { name: 'Your topic signals' });
	const cloudTag = cloud.getByRole('button', { name: 'Databases: Following' });
	await expect(cloud.getByRole('button').first()).toHaveAccessibleName('Databases: Following');
	await expect(cloud.getByRole('listitem')).toHaveCount(6);
	await expect(cloudTag).toHaveAccessibleDescription('Learned score +2');
	await page.getByRole('button', { name: 'Show all 8 topics' }).click();
	await expect(cloud.getByRole('listitem')).toHaveCount(8);
	await page.getByRole('button', { name: 'Show fewer topics' }).click();
	await expect(cloud.getByRole('listitem')).toHaveCount(6);
	await cloudTag.click();
	await expect(cloud.getByRole('button', { name: 'Databases: Muted' })).toBeVisible();
	await expect(storyTags.getByRole('button', { name: 'Databases: Muted' })).toBeVisible();
	const picker = page.getByRole('group', { name: 'Choose topics' });
	const gpu = picker.getByRole('button', { name: 'GPUs: Neutral' });
	await gpu.click();
	await picker.getByRole('button', { name: 'GPUs: Following' }).click();
	await expect(picker.getByRole('button', { name: 'GPUs: Muted' })).toBeVisible();
	await picker.getByRole('button', { name: 'GPUs: Muted' }).click();
	const pickerButtons = picker.getByRole('button');
	const pickerLayout = () =>
		pickerButtons.evaluateAll((buttons) =>
			buttons.map((button) => {
				const { x, y, width, height } = button.getBoundingClientRect();
				const container = button.parentElement!.getBoundingClientRect();
				return [x - container.x, y - container.y, width, height];
			})
		);
	await expect(picker.getByRole('button', { name: 'EU policy: Neutral' })).toBeVisible();
	const initialLayout = await pickerLayout();
	expect(new Set(initialLayout.map(([, , , height]) => height)).size).toBe(1);
	for (const state of ['Neutral', 'Following', 'Muted']) {
		const topic = picker.getByRole('button', { name: `EU policy: ${state}` });
		await expect(topic.locator('svg')).toBeVisible();
		await expect(topic).toHaveCSS('white-space', 'nowrap');
		expect(await pickerLayout()).toEqual(initialLayout);
		await topic.click();
	}
	await expect(picker.getByRole('button', { name: 'EU policy: Neutral' })).toBeVisible();
	expect(await pickerLayout()).toEqual(initialLayout);
	await picker.getByRole('button', { name: 'Databases: Muted' }).click();
	await expect(picker.getByRole('button', { name: 'Databases: Neutral' })).toBeVisible();
	await expect(cloud.getByRole('button', { name: 'Databases: Neutral' })).toBeVisible();
	await expect(storyTags.getByRole('button', { name: 'Databases: Neutral' })).toBeVisible();
	await insights.click();
	await expect(customize).toHaveAttribute('aria-expanded', 'false');
	await expect(insights).toHaveAttribute('aria-expanded', 'true');
	await expect(page.getByText('4 / 100', { exact: true })).toBeVisible();
	await expect(picker).toBeHidden();
	await insights.click();
	await expect(page.getByRole('heading', { name: 'Ranking activity' })).toBeHidden();
});

test('browser reload applies new feedback to a restored For you feed', async ({ page }) => {
	await feedFixtures(page, () => ranked);
	await page.goto('/');
	await page.getByRole('button', { name: 'For you', exact: true }).click();
	const rows = page.locator('.story-row');
	await expect(rows.first()).toHaveAttribute('id', 'story-1000');
	const target = page.locator('#story-1025');
	await target.getByRole('button', { name: 'More like this', exact: true }).click();
	await target.getByRole('button', { name: /Save for later/ }).click();
	await expect(rows.first()).toHaveAttribute('id', 'story-1000');
	await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
	await page.reload();
	await expect(rows.first()).toHaveAttribute('id', 'story-1025', { timeout: 15_000 });
	await target.getByRole('button', { name: 'Why this story moved up' }).click();
	await expect(target.locator('.story-insight-copy')).toContainText(
		'Both counted toward its ranking.'
	);
});

test('Home Screen resume keeps personalized order and identifies fresh HN arrivals', async ({
	page
}) => {
	const current = [newId, ...ranked];
	const anchor = 1035;
	const displayPrefix = [...ranked.slice(25, 50), ...ranked.slice(0, 25), ...ranked.slice(50, 100)];
	await feedFixtures(page, () => current);
	await page.addInitScript(
		({ ranked, displayPrefix, anchor }) => {
			localStorage.setItem(
				'whn-recommendations-v1',
				JSON.stringify({ mode: 'personal', strength: 'strong', feedback: [] })
			);
			localStorage.setItem(
				'whn-reading-position-v1',
				JSON.stringify({
					feed: 'top',
					at: Date.now(),
					anchors: [anchor],
					offset: 12,
					ids: ranked,
					displayPrefix,
					insights: {}
				})
			);
		},
		{ ranked, displayPrefix, anchor }
	);
	await page.goto('/?launch=1');
	const restored = page.locator(`#story-${anchor}`);
	await expect(page.getByRole('button', { name: 'For you' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(restored).toBeInViewport();
	await expect
		.poll(() =>
			restored.evaluate((el) =>
				Math.round(
					el.getBoundingClientRect().top -
						document.querySelector('.site-header')!.getBoundingClientRect().bottom
				)
			)
		)
		.toBe(12);
	const notice = page.getByRole('button', { name: /New stories above/ });
	await expect(notice).toBeVisible();
	await notice.click();
	await expect(page.locator(`#story-${newId}`)).toBeInViewport();
	await expect(notice).toBeHidden();
});

test('an older Home Screen position gets new insights without losing the anchor', async ({
	page
}) => {
	const anchor = 1025;
	await feedFixtures(page, () => ranked);
	await page.addInitScript(
		({ ranked, story }) => {
			localStorage.setItem(
				'whn-recommendations-v1',
				JSON.stringify({ mode: 'personal', feedback: [{ ...story, vote: 'more' }] })
			);
			localStorage.setItem(
				'whn-reading-position-v1',
				JSON.stringify({
					feed: 'top',
					at: Date.now(),
					anchors: [story.id],
					offset: 12,
					ids: ranked,
					displayPrefix: ranked.slice(0, 100),
					matches: { [story.id]: '+1025' }
				})
			);
		},
		{ ranked, story: story(anchor) }
	);
	await page.goto('/?launch=1');
	const restored = page.locator(`#story-${anchor}`);
	const bulb = restored.getByRole('button', { name: 'Why this story moved up' });
	await expect(bulb).toBeInViewport();
	await bulb.click();
	await expect(restored.getByText(/You marked this story/)).toBeVisible();
});
