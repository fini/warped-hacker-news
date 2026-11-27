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
	await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
	await page.getByRole('button', { name: 'Refresh', exact: true }).click();
	await expect(rows.first()).toHaveAttribute('id', 'story-1025');
	await rows.first().getByLabel('Why this story moved up').click();
	await expect(rows.first().getByText(/You marked this story/)).toBeVisible();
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
	await page.getByText('Feed feedback', { exact: true }).click();
	await page.getByRole('button', { name: 'Reset feedback' }).click();
	await expect(
		page.locator('#story-1025').getByRole('button', { name: 'More like this' })
	).toHaveAttribute('aria-pressed', 'false');
	await hnOrder.click();
	await expect(hnOrder).toHaveAttribute('aria-pressed', 'true');
	await expect(rows.first()).toHaveAttribute('id', 'story-1000');
	await page.goto('/?page=2');
	await expect(forYou).toHaveCount(0);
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
					displayPrefix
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
