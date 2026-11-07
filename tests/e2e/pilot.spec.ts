// The pilot journey from PLAN.md: one restaurant, mustard allergy, real browser, real local database.
import { expect, test, type Page } from '@playwright/test';

const id = Math.random().toString(36).slice(2, 8);
const slug = `pilot-${id}`;
const password = 'password-123456';

async function signUp(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
}

async function addItem(page: Page, name: string, opts: { ingredients?: string; contains?: string[] } = {}) {
  await page.goto('/admin/items/new');
  await page.getByLabel('Name').fill(name);
  if (opts.ingredients) {
    await page.getByLabel('Ingredients').fill(opts.ingredients);
    await page.getByRole('button', { name: 'Tag allergens from this text' }).click();
  }
  for (const a of opts.contains ?? []) await page.getByRole('radiogroup', { name: a }).getByText('Contains', { exact: true }).click();
  await page.getByRole('button', { name: 'Save and confirm these are correct' }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();
}

async function addPart(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Add an ingredient or component' }).fill(name);
  await page.getByRole('option', { name, exact: true }).click();
}

async function addDish(page: Page, name: string, parts: { part: string; removable?: boolean }[], stations: string[] = []) {
  await page.goto('/admin/dishes');
  await page.getByLabel('Dish name').fill(name);
  await page.getByLabel('Section').fill('Apps');
  await page.getByRole('button', { name: 'Add dish' }).click();
  await page.waitForURL(/\/admin\/dishes\/[0-9a-f-]{36}/);
  for (const p of parts) {
    await addPart(page, p.part);
    await expect(page.getByRole('link', { name: p.part, exact: true })).toBeVisible();
    if (p.removable) {
      await page.locator('li', { has: page.getByRole('link', { name: p.part, exact: true }) }).getByLabel('Can be left off').check();
      await page.waitForLoadState('networkidle');
    }
  }
  for (const st of stations) await page.getByRole('checkbox', { name: new RegExp(`^${st}`) }).check();
  await submit(page, 'Save stations');
  await expect(page.getByText('Not answered yet')).toBeHidden();
  await page.getByLabel('On the menu (guests can see it)').check();
  await submit(page, 'Save details');
  // Signing off sends the version the page shows; reload so it is the version just saved, not the one before.
  await page.reload();
  await page.getByRole('button', { name: /^I confirm the parts/ }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();
}

/** Click a server-action button and wait for its round trip, so the next click sees the refreshed page. */
async function submit(page: Page, name: string | RegExp) {
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST'),
    page.getByRole('button', { name }).click(),
  ]);
}

async function pickAllergy(page: Page, name: string) {
  await page.getByLabel('Allergies', { exact: true }).click();
  await page.getByRole('checkbox', { name }).first().check();
  await page.keyboard.press('Escape');
}

const dishCard = (page: Page, name: string) => page.locator('li', { has: page.getByText(name, { exact: true }) });

test('owner sets up a menu; a mustard-allergic guest sees red, yellow, shared and safe', async ({ page, context }) => {
  await signUp(page, `owner-${id}@example.com`);
  await page.waitForURL('**/setup');
  await page.getByLabel('Restaurant name').fill('Table Hoppers Diner');
  await page.getByLabel('Menu web address').fill(slug);
  await page.getByLabel('Your name, as shown on sign-offs').fill('Chef Mike');
  await page.getByRole('button', { name: 'Create restaurant' }).click();
  await page.waitForURL('**/admin');

  // Tagging from label text: mustard hides in the mayo, soybean oil is exempt.
  await page.goto('/admin/items/new');
  await page.getByLabel('Name').fill('Dijon mayo');
  await page.getByLabel('Ingredients').fill('Soybean oil, water, egg yolks, vinegar, salt, mustard flour, natural flavors');
  await page.getByRole('button', { name: 'Tag allergens from this text' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Egg' }).getByRole('radio', { name: 'Contains' })).toBeChecked();
  await expect(page.getByRole('radiogroup', { name: 'Mustard' }).getByRole('radio', { name: 'Contains' })).toBeChecked();
  await expect(page.getByRole('radiogroup', { name: 'Soy' }).getByRole('radio', { name: 'No' })).toBeChecked();
  await expect(page.getByText('natural flavor', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save and confirm these are correct' }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();

  await addItem(page, 'Cotija cheese', { contains: ['Milk'] });
  await addItem(page, 'Corn');
  await addItem(page, 'Potato');
  await addItem(page, 'Yellow mustard', { contains: ['Mustard'] });

  // One component, used by a dish as a removable part.
  await page.goto('/admin/components');
  await page.getByLabel('New component name').fill('Street corn sauce');
  await page.getByRole('button', { name: 'Add component' }).click();
  await page.waitForURL(/\/admin\/components\/[0-9a-f-]{36}/);
  const sauceUrl = page.url();
  for (const part of ['Dijon mayo', 'Cotija cheese']) {
    await addPart(page, part);
    await expect(page.getByRole('link', { name: part, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: /^I confirm this recipe/ }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();

  await addDish(page, 'Mexican street corn', [{ part: 'Corn' }, { part: 'Street corn sauce', removable: true }]);
  // The hot dogs go in the fryer, so the fries share it with mustard without anyone saying so.
  await addDish(page, 'Mini hot dogs', [{ part: 'Yellow mustard' }], ['Fryer']);
  await addDish(page, 'Fries', [{ part: 'Potato' }], ['Fryer']);
  await addDish(page, 'Grilled corn', [{ part: 'Corn' }]);

  // Guest view.
  await page.goto(`/r/${slug}`);
  await expect(page.getByText('Tell your server about any allergy before you order')).toBeVisible();
  await pickAllergy(page, 'Mustard');
  await expect(page.getByText('Mini hot dogs')).toBeHidden();
  await expect(dishCard(page, 'Mexican street corn')).toContainText('Can be made without Mustard: Ask for it without the street corn sauce.');
  await expect(dishCard(page, 'Fries')).toContainText('uses the shared fryer');
  await expect(dishCard(page, 'Grilled corn')).toContainText(/Safe for Mustard\. Checked by Chef Mike/);

  // Offline: the last loaded menu still filters.
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await pickAllergy(page, 'Mustard');
  
  await expect(dishCard(page, 'Grilled corn')).toContainText('Safe for Mustard');
  await context.setOffline(false);

  // Supplier changes the mayo: dishes using it lose their sign-off until the item is re-confirmed, with no dish re-sign.
  await page.goto('/admin/items');
  await page.getByRole('link', { name: /Dijon mayo/ }).click();
  await page.getByLabel('Ingredients').fill('Canola oil, water, egg yolks, vinegar, salt, mustard flour, garlic');
  await page.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.getByText('Needs sign-off')).toBeVisible();
  await page.goto(`/r/${slug}`);
  await pickAllergy(page, 'Mustard');
  await expect(dishCard(page, 'Mexican street corn')).toContainText('Not verified recently');
  await expect(dishCard(page, 'Grilled corn')).toContainText('Safe for Mustard'); // untouched dish stays safe

  await page.goto('/admin/due');
  await expect(page.getByRole('link', { name: 'Dijon mayo' })).toBeVisible();
  await page.getByRole('link', { name: 'Dijon mayo' }).click();
  await page.getByRole('button', { name: /^I confirm these ingredients/ }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();
  await page.goto(`/r/${slug}`);
  await pickAllergy(page, 'Mustard');
  await expect(dishCard(page, 'Mexican street corn')).toContainText('Can be made without Mustard: Ask for it without the street corn sauce.');
  await page.goto(sauceUrl);
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible(); // component sign-off untouched

  // Staff join by code and can read but not change anything.
  await page.goto('/admin/settings');
  const code = (await page.locator('code').textContent())!.trim();
  await page.getByRole('button', { name: /^Sign out/ }).click();
  await signUp(page, `staff-${id}@example.com`);
  await page.waitForURL('**/setup');
  await page.getByLabel('Join code').fill(code);
  await page.getByLabel('Your name', { exact: true }).fill('Sam');
  await page.getByRole('button', { name: 'Join' }).click();
  await page.waitForURL('**/admin');
  await page.goto('/admin/dishes');
  await expect(page.getByRole('button', { name: 'Add dish' })).toHaveCount(0);
  await page.getByRole('link', { name: /Mexican street corn/ }).click();
  await expect(page.getByRole('button', { name: /^I confirm/ })).toHaveCount(0);
});

test('a missing ingredient or recipe can be made from the dish, and lands back in it', async ({ page }) => {
  await signUp(page, `owner-${id}b@example.com`);
  await page.waitForURL('**/setup');
  await page.getByLabel('Restaurant name').fill('Inline Diner');
  await page.getByLabel('Menu web address').fill(`${slug}-b`);
  await page.getByLabel('Your name, as shown on sign-offs').fill('Chef Ana');
  await page.getByRole('button', { name: 'Create restaurant' }).click();
  await page.waitForURL('**/admin');
  await page.goto('/admin/dishes');
  await page.getByLabel('Dish name').fill('Burger');
  await page.getByLabel('Section').fill('Mains');
  await page.getByRole('button', { name: 'Add dish' }).click();
  await page.waitForURL(/\/admin\/dishes\/[0-9a-f-]{36}/);

  // A new ingredient, made in place, lands in the dish; its row then says whether it can be left off.
  await page.getByRole('combobox', { name: 'Add an ingredient or component' }).fill('Brioche bun');
  await page.getByRole('option', { name: '+ New “Brioche bun”' }).click();
  await expect(page.getByRole('group', { name: 'New ingredient or component' }).getByLabel('Name')).toHaveValue('Brioche bun');
  await page.getByLabel('Contains', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'Wheat' }).check();
  await page.keyboard.press('Escape');
  await page.getByLabel(/I’ve checked these allergens/).check();
  await page.getByRole('button', { name: 'Create and add' }).click();
  const bun = page.locator('li', { has: page.getByRole('link', { name: 'Brioche bun', exact: true }) });
  await expect(bun).toContainText('Wheat');
  await bun.getByLabel('Can be left off').check();
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(page.locator('li', { has: page.getByRole('link', { name: 'Brioche bun', exact: true }) }).getByLabel('Can be left off')).toBeChecked();

  // A new component with an existing and a brand-new sub-ingredient.
  await page.getByRole('combobox', { name: 'Add an ingredient or component' }).fill('House sauce');
  await page.getByRole('option', { name: '+ New “House sauce”' }).click();
  await page.getByRole('button', { name: 'Component' }).click();
  const inside = page.getByRole('combobox', { name: 'Add to this component' });
  await inside.fill('Brioche');
  await page.getByRole('option', { name: 'Brioche bun', exact: true }).click();
  await inside.fill('Smoked paprika');
  await page.getByRole('option', { name: '+ New “Smoked paprika”' }).click();
  await page.getByRole('button', { name: 'Create and add' }).click();
  await expect(page.locator('li', { has: page.getByRole('link', { name: 'House sauce', exact: true }) })).toContainText('Brioche bun, Smoked paprika');
});
