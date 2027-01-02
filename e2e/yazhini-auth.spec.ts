import { expect, test } from '@playwright/test';
test.use({ serviceWorkers: 'block' });

test('Yazhini redirects unauthenticated users', async ({ page }) => {
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (['http://localhost:5000', 'http://127.0.0.1:5000'].includes(url.origin) && url.pathname.startsWith('/api/')) return route.fulfill({ status: 401, json: { message: 'Synthetic unauthenticated response.' } });
        if (url.origin !== 'http://127.0.0.1:3000') return route.abort();
        if (['/yazhini', '/login'].includes(url.pathname) || url.pathname.startsWith('/_next/') || url.pathname === '/favicon.ico') return route.continue();
        return route.abort();
    });
    await page.goto('/yazhini');
    await expect(page).toHaveURL(/\/login(?:[?#]|$)/);
});

test('synthetic HR sees calling unavailable while status denies initiation', async ({ page }) => {
    const requests: string[] = [];
    await page.addInitScript(() => {
        localStorage.setItem('workpulse_refresh_token', 'synthetic-refresh');
        localStorage.setItem('workpluse-cookie-consent-v1', JSON.stringify({ necessary: true, analytics: false, savedAt: new Date().toISOString() }));
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    });
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const method = route.request().method();
        if (!['http://127.0.0.1:3000', 'http://localhost:5000', 'http://127.0.0.1:5000'].includes(url.origin)) return route.abort();
        if (url.pathname.startsWith('/api/')) requests.push(method + ' ' + url.pathname);
        if (method === 'POST' && url.pathname === '/api/auth/refresh') return route.fulfill({ json: { success: true, data: { accessToken: 'synthetic-access' } } });
        if (method === 'GET' && url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: { id: 'synthetic-hr', role: 'HR', firstName: 'Test', lastName: 'HR' } } });
        if (method === 'GET' && url.pathname === '/api/ai/yazhini/status') return route.fulfill({ json: { data: { configured: false, liveCallsEnabled: false, canInitiate: false, missing: [] } } });
        if (method === 'GET' && ['/api/ai/yazhini/employees', '/api/ai/yazhini/calls'].includes(url.pathname)) return route.fulfill({ json: { data: [] } });
        if (method === 'GET' && (url.pathname === '/yazhini' || url.pathname.startsWith('/_next/') || url.pathname === '/favicon.ico')) return route.continue();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, data: [] } });
        return route.abort();
    });
    await page.goto('/yazhini');
    await expect(page.locator('#yazhini-blocker')).toHaveText('Calling is currently unavailable.');
    await expect(page.getByRole('button', { name: 'Call with Clocked' })).toBeDisabled();
    expect(requests).toContain('GET /api/ai/yazhini/status');
    expect(requests.filter((request) => request.startsWith('POST /api/ai/yazhini/'))).toEqual([]);

});

test('synthetic consent gates a mocked call request', async ({ page }) => {
    const posts: unknown[] = [];
    await page.addInitScript(() => {
        localStorage.setItem('workpulse_refresh_token', 'synthetic-refresh');
        localStorage.setItem('workpluse-cookie-consent-v1', JSON.stringify({ necessary: true, analytics: false, savedAt: new Date().toISOString() }));
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    });
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const method = route.request().method();
        if (url.origin !== 'http://127.0.0.1:3000') return route.abort();
        if (method === 'POST' && url.pathname === '/api/auth/refresh') return route.fulfill({ json: { success: true, data: { accessToken: 'synthetic-access' } } });
        if (method === 'GET' && url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: { id: 'synthetic-hr', role: 'HR', firstName: 'Test', lastName: 'HR' } } });
        if (method === 'GET' && url.pathname === '/api/ai/yazhini/status') return route.fulfill({ json: { data: { configured: true, liveCallsEnabled: true, canInitiate: true, missing: [] } } });
        if (method === 'GET' && url.pathname === '/api/ai/yazhini/employees') return route.fulfill({ json: { data: [{ id: 'synthetic-employee', firstName: 'Test', lastName: 'Employee', phone: '0000000000' }] } });
        if (method === 'GET' && url.pathname === '/api/ai/yazhini/calls') return route.fulfill({ json: { data: [] } });
        if (method === 'POST' && url.pathname.startsWith('/api/ai/yazhini/')) { posts.push(route.request().postDataJSON()); return route.fulfill({ json: { success: true, data: {} } }); }
        if (method === 'GET' && (url.pathname === '/yazhini' || url.pathname.startsWith('/_next/') || url.pathname === '/favicon.ico')) return route.continue();
        return route.abort();
    });
    await page.goto('/yazhini');
    const callButton = page.getByRole('button', { name: 'Call with Clocked' });
    await expect(callButton).toBeDisabled();
    await page.locator('#new-call').getByRole('button', { name: /Test Employee/ }).click();
    await expect(callButton).toBeDisabled();
    await page.locator('#new-call').getByRole('checkbox').check();
    await expect(callButton).toBeEnabled();
    await callButton.click();
    await expect.poll(() => posts).toHaveLength(1);
    const postedCall = posts[0] as Record<string, unknown>;
    expect(postedCall).toMatchObject({ employeeId: 'synthetic-employee', purpose: 'MISSING_PUNCH', employeeConsentAcknowledged: true });
    expect(postedCall.dispatchRequestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    await expect(page.locator('#new-call').getByRole('checkbox')).not.toBeChecked();
});

test('unknown dispatch keeps its request key across an explicit retry', async ({ page }) => {
    const ids: string[] = [];
    await page.addInitScript(() => {
        localStorage.setItem('workpulse_refresh_token', 'synthetic-refresh');
        localStorage.setItem('workpluse-cookie-consent-v1', JSON.stringify({ necessary: true, analytics: false, savedAt: new Date().toISOString() }));
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    });
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const method = route.request().method();
        if (url.pathname.startsWith('/api/')) {
            if (method === 'POST' && url.pathname === '/api/auth/refresh') return route.fulfill({ json: { success: true, data: { accessToken: 'synthetic-access' } } });
            if (method === 'GET' && url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: { id: 'synthetic-hr', role: 'HR', firstName: 'Test', lastName: 'HR' } } });
            if (method === 'GET' && url.pathname === '/api/ai/yazhini/status') return route.fulfill({ json: { data: { configured: true, liveCallsEnabled: true, canInitiate: true, missing: [] } } });
            if (method === 'GET' && url.pathname === '/api/ai/yazhini/employees') return route.fulfill({ json: { data: [{ id: 'synthetic-employee', firstName: 'Test', lastName: 'Employee', phone: '0000000000' }] } });
            if (method === 'GET' && url.pathname === '/api/ai/yazhini/calls') return route.fulfill({ json: { data: [] } });
            if (method === 'POST' && url.pathname === '/api/ai/yazhini/calls') {
                ids.push(route.request().postDataJSON().dispatchRequestId);
                return route.fulfill({ json: { success: true, data: { status: 'DISPATCH_UNKNOWN', outcomeCode: 'DISPATCH_RESULT_UNKNOWN' } } });
            }
            return route.fulfill({ json: { success: true, data: [] } });
        }
        if (url.origin !== 'http://127.0.0.1:3000') return route.abort();
        if (url.pathname === '/yazhini' || url.pathname === '/login' || url.pathname.startsWith('/_next/') || url.pathname === '/favicon.ico') return route.continue();
        return route.abort();
    });
    await page.goto('/yazhini');
    const checkbox = page.locator('#new-call').getByRole('checkbox');
    const callButton = page.getByRole('button', { name: 'Call with Clocked' });
    await page.locator('#new-call').getByRole('button', { name: /Test Employee/ }).click();
    await checkbox.check();
    await callButton.click();
    await expect(page.getByText(/call result is not confirmed yet/i)).toBeVisible();
    const key = 'clocked-yazhini-dispatch:synthetic-employee:MISSING_PUNCH';
    const firstId = await page.evaluate((storageKey) => sessionStorage.getItem(storageKey), key);
    expect(firstId).toMatch(/^[0-9a-f-]{36}$/i);
    await expect(page.getByText('Ready to call')).toBeVisible();
    await checkbox.check();
    await callButton.click();
    await expect.poll(() => ids.length).toBe(2);
    expect(ids).toEqual([firstId, firstId]);
    await expect.poll(() => page.evaluate((storageKey) => sessionStorage.getItem(storageKey), key)).toBe(firstId);
});

test('definite FAILED dispatch clears its key so a new explicit request gets a fresh ID', async ({ page }) => {
    const ids: string[] = [];
    let dispatchCount = 0;
    await page.addInitScript(() => {
        localStorage.setItem('workpulse_refresh_token', 'synthetic-refresh');
        localStorage.setItem('workpluse-cookie-consent-v1', JSON.stringify({ necessary: true, analytics: false, savedAt: new Date().toISOString() }));
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    });
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const method = route.request().method();
        if (url.pathname.startsWith('/api/')) {
            if (method === 'POST' && url.pathname === '/api/auth/refresh') return route.fulfill({ json: { success: true, data: { accessToken: 'synthetic-access' } } });
            if (method === 'GET' && url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: { id: 'synthetic-hr', role: 'HR', firstName: 'Test', lastName: 'HR' } } });
            if (method === 'GET' && url.pathname === '/api/ai/yazhini/status') return route.fulfill({ json: { data: { configured: true, liveCallsEnabled: true, canInitiate: true, missing: [] } } });
            if (method === 'GET' && url.pathname === '/api/ai/yazhini/employees') return route.fulfill({ json: { data: [{ id: 'synthetic-employee', firstName: 'Test', lastName: 'Employee', phone: '0000000000' }] } });
            if (method === 'GET' && url.pathname === '/api/ai/yazhini/calls') return route.fulfill({ json: { data: [] } });
            if (method === 'POST' && url.pathname === '/api/ai/yazhini/calls') {
                ids.push(route.request().postDataJSON().dispatchRequestId);
                dispatchCount += 1;
                const data = dispatchCount === 1 ? { status: 'FAILED', outcomeCode: 'PROVIDER_REJECTED' } : { status: 'IN_PROGRESS' };
                return route.fulfill({ json: { success: true, data } });
            }
            return route.fulfill({ json: { success: true, data: [] } });
        }
        if (url.origin !== 'http://127.0.0.1:3000') return route.abort();
        if (url.pathname === '/yazhini' || url.pathname === '/login' || url.pathname.startsWith('/_next/') || url.pathname === '/favicon.ico') return route.continue();
        return route.abort();
    });
    await page.goto('/yazhini');
    const checkbox = page.locator('#new-call').getByRole('checkbox');
    const callButton = page.getByRole('button', { name: 'Call with Clocked' });
    await page.locator('#new-call').getByRole('button', { name: /Test Employee/ }).click();
    await checkbox.check();
    await callButton.click();
    await expect(page.getByText(/Exotel rejected this call request/i)).toBeVisible();
    const key = 'clocked-yazhini-dispatch:synthetic-employee:MISSING_PUNCH';
    await expect.poll(() => page.evaluate((storageKey) => sessionStorage.getItem(storageKey), key)).toBeNull();
    await expect(page.getByText('Ready to call')).toBeVisible();
    await checkbox.check();
    await callButton.click();
    await expect.poll(() => ids.length).toBe(2);
    expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(ids[1]).toMatch(/^[0-9a-f-]{36}$/i);
    expect(ids[1]).not.toBe(ids[0]);
});
