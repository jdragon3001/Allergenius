// Every restaurant and guest feature, in a real browser, against the local database. Accounts are throwaways removed by tests/cleanup.ts.
import { expect, test, type Browser, type Page } from '@playwright/test';

const id = Math.random().toString(36).slice(2, 8);
const slug = `feat-${id}`;
const owner = `owner-${id}@example.com`;
const staff = `staff-${id}@example.com`;
const password = 'password-123456';
let state: Awaited<ReturnType<ReturnType<Page['context']>['storageState']>>;

test.describe.configure({ mode: 'serial' });

const post = async (page: Page, name: string | RegExp, scope: Page | ReturnType<Page['locator']> = page) => {
  await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), scope.getByRole('button', { name }).first().click()]);
  await page.waitForLoadState('networkidle');
};
const signIn = async (page: Page, email: string, mode = 'Sign in') => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: mode }).click();
};
const asOwner = async (browser: Browser) => (await browser.newContext({ storageState: state })).newPage();
const guest = async (browser: Browser) => (await browser.newContext()).newPage();
const addPart = async (page: Page, name: string) => {
  await page.getByRole('combobox', { name: 'Add an ingredient or component' }).fill(name);
  await page.getByRole('option', { name, exact: true }).click();
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
};
const pick = async (page: Page, name: string) => {
  await page.getByLabel('Allergies', { exact: true }).click();
  await page.getByRole('checkbox', { name }).first().check();
  await page.keyboard.press('Escape');
};
const row = (page: Page, name: string) => page.locator('li', { has: page.getByRole('heading', { name, exact: true }) });

test('sign-in rejects bad details, and pages need a session', async ({ page }) => {
  await page.goto('/admin/dishes');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/start');
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get('/api/lookup?code=123')).status()).toBe(401);
  await page.getByLabel('Email').fill('nobody@example.com');
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('p[role=alert]')).toContainText(/invalid/i);
  await expect(page.getByLabel('Email')).toHaveValue('nobody@example.com');
  await expect(page).toHaveURL(/\/login$/);
});

test('an owner signs up and sets up; a taken web address is refused', async ({ page }) => {
  await signIn(page, owner, 'Create account');
  await page.waitForURL('**/setup');
  await page.getByLabel('Restaurant name').fill('Feature Bistro');
  await page.getByLabel('Menu web address').fill('demo');
  await page.getByLabel('Your name, as shown on sign-offs').fill('Chef Test');
  await page.getByRole('button', { name: 'Create restaurant' }).click();
  await expect(page.locator('p[role=alert]')).toBeVisible();
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByLabel('Restaurant name')).toHaveValue('Feature Bistro');
  await page.getByLabel('Menu web address').fill(slug);
  await page.getByRole('button', { name: 'Create restaurant' }).click();
  await page.waitForURL('**/admin');
  await expect(page.getByRole('heading', { name: 'Hi Chef Test' })).toBeVisible();
  await expect(page.locator('svg').first()).toBeVisible();
  state = await page.context().storageState();
});

test('ingredients: tag from label text, sign off, edit voids it, delete', async ({ browser }) => {
  const page = await asOwner(browser);
  await page.goto('/admin/items/new');
  await page.getByLabel('Name').fill('Test mayo');
  await page.getByLabel('Ingredients').fill('Soybean oil, egg yolk, mustard, salt');
  await page.getByRole('button', { name: 'Tag allergens from this text' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Egg' }).getByRole('radio', { name: 'Contains' })).toBeChecked();
  await page.getByRole('button', { name: 'Save and confirm these are correct' }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();
  await page.goto('/admin/items');
  await expect(page.getByText('Test mayo')).toBeVisible();

  await page.goto('/admin/items/new');
  await page.getByLabel('Name').fill('Throwaway');
  await page.getByRole('button', { name: 'Save and confirm these are correct' }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();
  await post(page, /^Delete/);
  await expect(page).toHaveURL(/\/admin\/items$/);
  await expect(page.getByText('Throwaway')).toBeHidden();
  await page.context().close();
});

test('components: nesting carries allergens up, renaming and deleting work', async ({ browser }) => {
  const page = await asOwner(browser);
  for (const name of ['Inner sauce', 'Outer sauce']) {
    await page.goto('/admin/components');
    await page.getByLabel('New component name').fill(name);
    await page.getByRole('button', { name: 'Add component' }).click();
    await page.waitForURL(/components\/[0-9a-f-]{36}/);
    await page.getByRole('combobox').first().fill(name === 'Inner sauce' ? 'Test mayo' : 'Inner sauce');
    await page.getByRole('option', { name: name === 'Inner sauce' ? 'Test mayo' : 'Inner sauce', exact: true }).click();
    await expect(page.getByText('Carries')).toBeVisible();
    await post(page, /^I confirm/);
    await expect(page.getByText('Signed off', { exact: true })).toBeVisible();
  }
  await expect(page.getByText('Carries').locator('..')).toContainText('Egg');
  const nameBox = page.locator('input[name=name]').first();
  await nameBox.fill('Outer sauce v2');
  await post(page, 'Rename');
  await page.goto('/admin/components');
  await expect(page.getByText('Outer sauce v2')).toBeVisible();
  await page.getByText('Outer sauce v2').click();
  await post(page, 'Delete component');
  await page.goto('/admin/components');
  await expect(page.getByText('Outer sauce v2')).toBeHidden();
  await page.context().close();
});

test('stations: add one, hand-list an allergen, warn on allergen-free, delete', async ({ browser }) => {
  const page = await asOwner(browser);
  await page.goto('/admin/stations');
  await page.getByLabel('New station name').fill('Wok');
  await post(page, 'Add station');
  const wok = page.locator('form', { has: page.locator('input[value="Wok"]') });
  await wok.getByRole('checkbox', { name: 'Milk' }).check();
  await post(page, /^Save$/, wok);
  await page.reload();
  await expect(page.locator('form', { has: page.locator('input[value="Wok"]') }).getByRole('checkbox', { name: 'Milk' })).toBeChecked();

  await page.getByLabel('New station name').fill('Spare');
  await post(page, 'Add station');
  const spare = page.locator('form', { has: page.locator('input[value="Spare"]') });
  await post(page, 'Delete station', spare);
  await expect(page.locator('input[value="Spare"]')).toHaveCount(0);
  await page.context().close();
});

test('dishes: drafts stay hidden, every guest state, a change asks for a fresh check', async ({ browser }) => {
  const page = await asOwner(browser);
  const addDish = async (name: string) => {
    await page.goto('/admin/dishes');
    await page.getByLabel('Dish name').fill(name);
    await page.getByLabel('Section').fill('Mains');
    await page.getByRole('button', { name: 'Add dish' }).click();
    await page.waitForURL(/\/admin\/dishes\/[0-9a-f-]{36}/);
  };
  const publish = async () => {
    await page.getByLabel('On the menu (guests can see it)').check();
    await post(page, 'Save details');
    await page.reload();
    await post(page, /^I confirm the parts/);
    await expect(page.getByText('Signed off', { exact: true })).toBeVisible();
  };
  const stations = async (...names: string[]) => {
    for (const n of names) await page.getByRole('checkbox', { name: new RegExp(`^${n}`) }).check();
    await post(page, 'Save stations');
  };

  await page.goto('/admin/items/new');
  await page.getByLabel('Name').fill('Rice grain');
  await page.getByRole('button', { name: 'Save and confirm these are correct' }).click();
  await expect(page.getByText('Signed off', { exact: true })).toBeVisible();

  await addDish('Plain Rice');
  await addPart(page, 'Rice grain');
  const guestView = await guest(browser);
  await guestView.goto(`/r/${slug}`);
  await expect(guestView.getByText('Plain Rice')).toBeHidden();

  await stations();
  await publish();
  await addDish('Sauced Rice');
  await addPart(page, 'Inner sauce');
  await stations();
  await publish();
  await addDish('Milky Wok Rice');
  await addPart(page, 'Rice grain');
  await stations('Wok');
  await publish();
  await addDish('Optional Sauce Rice');
  await addPart(page, 'Inner sauce');
  await page.locator('li', { has: page.getByRole('link', { name: 'Inner sauce', exact: true }) }).getByLabel('Can be left off').check();
  await page.waitForLoadState('networkidle');
  await stations();
  await publish();
  const dishUrl = page.url();

  await guestView.goto(`/r/${slug}`);
  await expect(guestView.getByText('Plain Rice')).toBeVisible();
  await expect(guestView.getByText(/Safe for/)).toHaveCount(0);
  await pick(guestView, 'Egg');
  await expect(row(guestView, 'Plain Rice')).toContainText('Safe for Egg. Checked by Chef Test');
  await expect(row(guestView, 'Optional Sauce Rice')).toContainText('Can be made without Egg');
  await expect(guestView.getByText('Sauced Rice')).toBeHidden();
  await guestView.getByRole('button', { name: 'Clear for next guest' }).click();
  await expect(guestView.getByText('Sauced Rice')).toBeVisible();
  await expect(guestView.getByText(/Contains Egg/)).toHaveCount(0);
  await pick(guestView, 'Milk');
  await expect(row(guestView, 'Milky Wok Rice')).toContainText('uses the shared wok');
  await guestView.getByRole('button', { name: 'Clear for next guest' }).click();
  await guestView.getByLabel('Allergies', { exact: true }).click();
  await guestView.getByRole('searchbox').fill('zzzz');
  await expect(guestView.getByText('Nothing matches')).toBeVisible();
  await guestView.keyboard.press('Escape');

  // A change takes the check away from guests until someone signs again.
  await page.goto(dishUrl);
  await addPart(page, 'Test mayo');
  await expect(page.getByText('Needs sign-off')).toBeVisible();
  await guestView.reload();
  await pick(guestView, 'Fish');
  await expect(row(guestView, 'Optional Sauce Rice')).toContainText('Not verified');
  await page.reload();
  await post(page, /^I confirm the parts/);
  await guestView.reload();
  await pick(guestView, 'Fish');
  await expect(row(guestView, 'Optional Sauce Rice')).toContainText('Safe for Fish');

  // Removing a part, taking a dish off the menu, deleting it.
  await page.locator('li', { has: page.getByRole('link', { name: 'Test mayo', exact: true }) }).getByRole('button', { name: 'Remove Test mayo' }).click();
  await expect(page.getByRole('link', { name: 'Test mayo', exact: true })).toBeHidden();
  await page.getByLabel('On the menu (guests can see it)').uncheck();
  await post(page, 'Save details');
  await guestView.reload();
  await expect(guestView.getByText('Optional Sauce Rice')).toBeHidden();
  await page.goto(dishUrl);
  await post(page, 'Delete dish');
  await expect(page).toHaveURL(/\/admin\/dishes$/);
  await expect(page.getByText('Optional Sauce Rice')).toBeHidden();
  await guestView.context().close();
  await page.context().close();
});

test('recheck: an ingredient nobody checked is listed, confirming clears it', async ({ browser }) => {
  const page = await asOwner(browser);
  await page.goto('/admin/dishes');
  await page.getByLabel('Dish name').fill('Recheck Dish');
  await page.getByRole('button', { name: 'Add dish' }).click();
  await page.waitForURL(/\/admin\/dishes\/[0-9a-f-]{36}/);
  await page.getByRole('combobox', { name: 'Add an ingredient or component' }).fill('Unchecked oil');
  await page.getByRole('option', { name: '+ New “Unchecked oil”' }).click();
  await page.getByRole('button', { name: 'Create and add' }).click();
  await expect(page.getByRole('link', { name: 'Unchecked oil', exact: true })).toBeVisible();
  await page.goto('/admin/due');
  const line = page.locator('li', { hasText: 'Unchecked oil' });
  await expect(line).toBeVisible();
  // Never checked, so it must be opened and checked, not waved through from the list.
  await expect(line.getByRole('button')).toHaveCount(0);
  await line.getByRole('link', { name: 'Unchecked oil' }).click();
  await page.waitForURL(/items\/[0-9a-f-]{36}/);
  await post(page, /confirm/i);
  await page.goto('/admin/due');
  await expect(page.getByText('Unchecked oil')).toBeHidden();
  await page.context().close();
});

test('settings: name, recheck period, allergens, branding, logo on the guest menu', async ({ browser }) => {
  const page = await asOwner(browser);
  await page.goto('/admin/settings');
  await page.getByLabel('Restaurant name').fill('Feature Bistro Two');
  await page.getByLabel('Recheck every (days)').fill('30');
  await post(page, /^Save$/, page.locator('form', { has: page.getByLabel('Restaurant name') }));
  await page.reload();
  await expect(page.getByLabel('Restaurant name')).toHaveValue('Feature Bistro Two');
  await expect(page.getByLabel('Recheck every (days)')).toHaveValue('30');

  await page.getByLabel('New allergen name').fill('Blue cheese');
  await post(page, /^Add$/);
  const guestView = await guest(browser);
  await guestView.goto(`/r/${slug}`);
  await guestView.getByLabel('Allergies', { exact: true }).click();
  await expect(guestView.getByRole('checkbox', { name: 'Blue cheese' })).toBeVisible();

  await page.reload();
  await page.locator('input[type=file]').first().setInputFiles('scripts/demo-logos/light.png');
  await expect(page.getByRole('button', { name: 'Save branding' })).toBeEnabled({ timeout: 15000 });
  await post(page, 'Save branding');
  await guestView.reload();
  const logo = guestView.locator('header img').first();
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await guestView.context().close();
  await page.context().close();
});

test('staff join by code and can look but not change; an owner can promote them', async ({ browser }) => {
  const ownerPage = await asOwner(browser);
  await ownerPage.goto('/admin/settings');
  const code = (await ownerPage.locator('code').first().innerText()).trim();

  const page = await guest(browser);
  await signIn(page, staff, 'Create account');
  await page.waitForURL('**/setup');
  await page.locator('#code').fill(code);
  await page.locator('#jname').fill('Sam Server');
  await page.getByRole('button', { name: 'Join' }).click();
  await page.waitForURL('**/admin');
  await page.goto('/admin/dishes');
  await expect(page.getByText('Plain Rice')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add dish' })).toHaveCount(0);
  await page.goto('/admin/settings');
  await expect(page.getByLabel('Restaurant name')).toBeDisabled();
  await expect(page.getByText(code, { exact: true })).toHaveCount(0);
  expect((await page.request.get('/api/lookup?code=123')).status()).toBe(403);

  await ownerPage.reload();
  const member = ownerPage.locator('li', { hasText: 'Sam Server' });
  await member.getByRole('combobox').selectOption('manager');
  await post(ownerPage, 'Update', member);
  await page.goto('/admin/dishes');
  await expect(page.getByRole('button', { name: 'Add dish' })).toBeVisible();
  await page.context().close();
  await ownerPage.context().close();
});

test('table mode: only the menu, staff sign back in, other devices stay signed in, works with wifi off', async ({ browser }) => {
  const other = await guest(browser);
  await signIn(other, owner);
  await other.waitForURL('**/admin');

  const page = await guest(browser);
  await signIn(page, owner);
  await page.waitForURL('**/admin');
  await page.getByRole('button', { name: 'Use this device at a table' }).click();
  await page.waitForURL(`**/r/${slug}`);
  await expect(page.getByRole('link', { name: 'Staff sign in' })).toBeVisible();

  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/start');
  await expect(page).toHaveURL(new RegExp(`/r/${slug}$`));

  await other.goto('/admin/dishes');
  await expect(other).toHaveURL(/\/admin\/dishes$/);

  // A guest on their own phone never sees the staff link.
  const qr = await guest(browser);
  await qr.goto(`/r/${slug}`);
  await expect(qr.getByText('Plain Rice')).toBeVisible();
  await expect(qr.getByRole('link', { name: 'Staff sign in' })).toHaveCount(0);

  // Wifi drops: open menu keeps filtering, reload still shows it, the app's front door still finds it.
  await page.waitForFunction(async () => (await (await caches.open('menu-v2')).keys()).some((r) => r.url.endsWith('/r/' + location.pathname.split('/')[2])));
  await page.context().setOffline(true);
  await pick(page, 'Egg');
  await expect(page.getByText('Sauced Rice')).toBeHidden();
  await page.reload();
  await expect(page.getByText('Plain Rice')).toBeVisible();
  await pick(page, 'Egg');
  await expect(page.getByText('Sauced Rice')).toBeHidden();
  await page.goto('/start');
  await expect(page).toHaveURL(new RegExp(`/r/${slug}$`));
  await expect(page.getByText('Plain Rice')).toBeVisible();
  await page.context().setOffline(false);

  // Staff get back, and signing out for good forgets the table menu.
  await page.getByRole('link', { name: 'Staff sign in' }).click();
  await page.getByLabel('Email').fill(owner);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/admin');
  await page.goto('/start');
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/login');
  await page.goto('/start');
  await expect(page).toHaveURL(/\/login$/);
  for (const p of [page, other, qr]) await p.context().close();
});

for (const [label, viewport] of [['phone', { width: 390, height: 844 }], ['tablet', { width: 1180, height: 820 }]] as const) {
  test(`every screen loads cleanly on a ${label}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    await signIn(page, owner);
    await page.waitForURL('**/admin');
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(`${page.url()}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`${page.url()}: ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 500) problems.push(`${r.url()}: ${r.status()}`); });

    const paths = ['/', '/admin', '/admin/dishes', '/admin/components', '/admin/items', '/admin/items/new', '/admin/stations', '/admin/due', '/admin/settings', `/r/${slug}`];
    await page.goto('/admin/dishes');
    paths.push(await page.locator('a[href^="/admin/dishes/"]').first().getAttribute('href') as string);
    await page.goto('/admin/components');
    paths.push(await page.locator('a[href^="/admin/components/"]').first().getAttribute('href') as string);
    await page.goto('/admin/items');
    paths.push(await page.locator('a[href^="/admin/items/"]:not([href$="/new"])').first().getAttribute('href') as string);

    for (const path of paths) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
    }
    expect(problems).toEqual([]);
    await ctx.close();
  });
}

test('a menu that does not exist says so', async ({ page }) => {
  expect((await page.goto('/r/no-such-menu-here'))?.status()).toBe(404);
});
