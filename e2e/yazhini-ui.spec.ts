import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';

test.use({ serviceWorkers: 'block' });

const reports = {
  hrQueryCategory: 'payroll_question',
  resolutionStatus: 'resolved',
  reportedVerificationStatus: 'verified',
  hrEscalation: false,
  conversationLanguage: 'English',
  callSummary: 'Synthetic report summary for an Alpha UI test.',
};

const calls = [
  {
    id: 'call-complete', employeeId: 'employee-ada', purpose: 'EMPLOYEE_SUPPORT', status: 'COMPLETED',
    outcomeCode: 'SUCCESS', capturedReason: 'Synthetic completed response', createdAt: '2026-12-30T10:00:00.000Z',
    employee: { firstName: 'Ada', lastName: 'Lovelace', employeeCode: 'SYN-001' }, ...reports,
  },
  {
    id: 'call-failed', employeeId: 'employee-grace', purpose: 'MISSING_PUNCH', status: 'FAILED',
    outcomeCode: 'NO_ANSWER', capturedReason: null, createdAt: '2026-12-29T10:00:00.000Z',
    employee: { firstName: 'Grace', lastName: 'Hopper', employeeCode: 'SYN-002' },
  },
  {
    id: 'call-pending', employeeId: 'employee-katherine', purpose: 'LEAVE_STATUS', status: 'PENDING',
    outcomeCode: null, capturedReason: null, createdAt: '2026-12-28T10:00:00.000Z',
    employee: { firstName: 'Katherine', lastName: 'Johnson', employeeCode: 'SYN-003' },
  },
];

async function mockAuthenticatedApp(page: Page, role: 'HR' | 'EMPLOYEE', handlers: (request: { method: string; pathname: string; body: any; headers: Record<string, string> }) => { status?: number; json: unknown } | undefined) {
  await page.addInitScript(() => localStorage.setItem('workpulse_refresh_token', 'synthetic-refresh-token'));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:3000') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const method = route.request().method();
    const body = method === 'POST' ? route.request().postDataJSON() : undefined;
    if (method === 'POST' && url.pathname === '/api/auth/refresh') return route.fulfill({ json: { success: true, data: { accessToken: 'synthetic-access-token' } } });
    if (method === 'GET' && url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: { id: `synthetic-${role.toLowerCase()}`, role, firstName: 'Synthetic', lastName: role, organizationId: 'synthetic-org' } } });
    const response = handlers({ method, pathname: url.pathname, body, headers: route.request().headers() });
    if (response) return route.fulfill({ status: response.status ?? 200, json: response.json });
    return route.fulfill({ json: { success: true, data: [] } });
  });
}

function hrResponse(method: string, pathname: string) {
  if (method === 'GET' && pathname === '/api/ai/yazhini/status') return { json: { data: { configured: false, liveCallsEnabled: false, canInitiate: false, missing: [] } } };
  if (method === 'GET' && pathname === '/api/ai/yazhini/employees') return { json: { data: [
    { id: 'employee-ada', firstName: 'Ada', lastName: 'Lovelace', employeeCode: 'SYN-001', phone: '0000000000', branch: { id: 'branch-a', name: 'Alpha Branch' }, department: { id: 'dept-eng', name: 'Engineering' } },
    { id: 'employee-grace', firstName: 'Grace', lastName: 'Hopper', employeeCode: 'SYN-002', phone: '0000000001', branch: { id: 'branch-b', name: 'Beta Branch' }, department: { id: 'dept-hr', name: 'People' } },
    { id: 'employee-katherine', firstName: 'Katherine', lastName: 'Johnson', employeeCode: 'SYN-003', phone: '0000000002', branch: { id: 'branch-a', name: 'Alpha Branch' }, department: { id: 'dept-eng', name: 'Engineering' } },
  ] } };
  if (method === 'GET' && pathname === '/api/ai/yazhini/calls') return { json: { data: calls } };
  return undefined;
}

test('HR call history searches employees, filters completed/failed/pending calls and shows structured outputs', async ({ page }) => {
  await mockAuthenticatedApp(page, 'HR', ({ method, pathname }) => hrResponse(method, pathname));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/yazhini');

  const employeeSearch = page.getByRole('searchbox', { name: 'Search employees' });
  await employeeSearch.fill('Katherine');
  const employeeList = page.getByRole('list', { name: 'Employee' });
  await expect(employeeList.getByRole('button', { name: /Katherine Johnson/ })).toBeVisible();
  await expect(employeeList.getByRole('button', { name: /Grace Hopper/ })).toHaveCount(0);
  await employeeSearch.fill('');
  await page.getByRole('combobox', { name: 'Filter employees by branch' }).selectOption('branch-b');
  await expect(employeeList.getByRole('button', { name: /Grace Hopper/ })).toBeVisible();
  await expect(employeeList.getByRole('button', { name: /Ada Lovelace/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Call with Clocked' })).toBeDisabled();

  const history = page.getByRole('region', { name: 'Call history' });
  await expect(history.getByText('Ada Lovelace')).toBeVisible();
  await expect(history.getByText('Grace Hopper')).toBeVisible();
  await expect(history.getByText('Katherine Johnson')).toBeVisible();

  await history.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(history.getByText('Ada Lovelace')).toBeVisible();
  await expect(history.getByText('Grace Hopper')).toHaveCount(0);
  await expect(history.getByText('Katherine Johnson')).toHaveCount(0);
  await history.getByRole('button', { name: 'All' }).click();
  await history.getByRole('button', { name: 'Not reached', exact: true }).click();
  await expect(history.getByText('Grace Hopper')).toBeVisible();
  await expect(history.getByText('Ada Lovelace')).toHaveCount(0);
  await history.getByRole('button', { name: 'In progress', exact: true }).click();
  await expect(history.getByText('Katherine Johnson')).toBeVisible();
  await expect(history.getByText('Grace Hopper')).toHaveCount(0);

  await history.getByRole('button', { name: 'All' }).click();
  await history.getByRole('searchbox', { name: 'Search call history' }).fill('SYN-002');
  await expect(history.getByText('Grace Hopper')).toBeVisible();
  await expect(history.getByText('Ada Lovelace')).toHaveCount(0);
  await history.getByRole('searchbox', { name: 'Search call history' }).fill('Ada');
  await history.getByRole('button', { name: 'Ada Lovelace' }).click();
  const report = history.getByRole('region', { name: 'Exotel session report' });
  for (const value of ['payroll_question', 'resolved', 'verified', 'English', reports.callSummary]) await expect(report.getByText(value)).toBeVisible();
  await expect(report.getByText('No', { exact: true })).toBeVisible();
});

test('HR CSV download contains synthetic calls and all six report fields', async ({ page }, testInfo) => {
  await mockAuthenticatedApp(page, 'HR', ({ method, pathname }) => hrResponse(method, pathname));
  await page.goto('/yazhini');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('region', { name: 'Call history' }).getByRole('button', { name: 'CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('voice-calls.csv');
  const output = testInfo.outputPath('synthetic-yazhini-calls.csv');
  await download.saveAs(output);
  const csv = await fs.readFile(output, 'utf8');
  for (const value of ['HR query category', 'Resolution status', 'Reported verification status', 'HR escalation', 'Conversation language', 'Call summary', 'Ada Lovelace', 'payroll_question', 'resolved', 'verified', 'No', 'English', reports.callSummary]) {
    expect(csv).toContain(value);
  }
  expect(csv).toContain('"COMPLETED"');
  expect(csv).toContain('"FAILED"');
  expect(csv).toContain('"PENDING"');
});

test('employee sees pending call, requests OTP, handles errors, expiry and successful verification with bearer auth', async ({ page }) => {
  const requests: { method: string; pathname: string; body: any; headers: Record<string, string> }[] = [];
  let pending: { callId: string; purpose: string; status: string; createdAt: string; verified: boolean }[] = [
    { callId: 'synthetic-call-1', purpose: 'EMPLOYEE_SUPPORT', status: 'PENDING', createdAt: '2026-12-30T10:00:00.000Z', verified: false },
  ];
  let otpRequestFails = true;
  let successfulOtpRequests = 0;
  await mockAuthenticatedApp(page, 'EMPLOYEE', (request) => {
    requests.push(request);
    if (request.method === 'GET' && request.pathname === '/api/ai/yazhini/identity/pending') return { json: { data: pending } };
    if (request.method === 'POST' && request.pathname.endsWith('/synthetic-call-1/otp')) {
      if (otpRequestFails) return { status: 503, json: { message: 'Synthetic OTP service unavailable.' } };
      successfulOtpRequests += 1;
      return { json: { data: { expiresInSeconds: successfulOtpRequests === 1 ? 2 : 120 } } };
    }
    if (request.method === 'POST' && request.pathname.endsWith('/synthetic-call-1/verify')) {
      expect(request.body).toEqual({ otp: '123456' });
      pending = [{ ...pending[0], verified: true }];
      return { json: { data: { expiresAt: new Date(Date.now() + 60_000).toISOString() } } };
    }
    return undefined;
  });
  await page.goto('/yazhini');
  await expect(page.getByRole('heading', { name: 'Verify my call' })).toBeVisible();
  await expect(page.getByText('Verification needed')).toBeVisible();
  const requestButton = page.getByRole('button', { name: 'Send code to registered mobile' });
  await requestButton.click();
  await expect.poll(() => requests.some((request) => request.method === 'POST' && request.pathname.endsWith('/synthetic-call-1/otp'))).toBe(true);
  await expect(page.getByText('Synthetic OTP service unavailable.', { exact: true })).toBeVisible();
  otpRequestFails = false;
  await requestButton.click();
  await expect(page.getByText(/Code expires in/)).toBeVisible();
  await expect(page.getByText('Code expired. Request a new one.')).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole('button', { name: 'Verify in Clocked' })).toBeDisabled();
  await page.getByRole('button', { name: 'Resend' }).click();
  await expect(page.getByText(/Code expires in 2:00/)).toBeVisible();
  const code = page.getByRole('textbox', { name: 'Six digit SMS code' });
  await code.fill('123456');
  await page.getByRole('button', { name: 'Verify in Clocked' }).click();
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
  await expect(page.getByText(/Verification remains active until/)).toBeVisible();
  const protectedRequests = requests.filter((request) => request.pathname.startsWith('/api/ai/yazhini/identity/'));
  expect(protectedRequests.length).toBeGreaterThanOrEqual(5);
  expect(protectedRequests.every((request) => request.headers.authorization === 'Bearer synthetic-access-token')).toBe(true);
});

test('employee verification page stays usable at desktop and narrow mobile viewport widths', async ({ page }) => {
  await mockAuthenticatedApp(page, 'EMPLOYEE', ({ method, pathname }) => method === 'GET' && pathname === '/api/ai/yazhini/identity/pending'
    ? { json: { data: [{ callId: 'synthetic-call-layout', purpose: 'LEAVE_STATUS', status: 'PENDING', createdAt: '2026-12-30T10:00:00.000Z', verified: false }] } }
    : undefined);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/yazhini');
    await expect(page.getByRole('button', { name: 'Send code to registered mobile' })).toBeVisible();
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth, `horizontal overflow at viewport ${width}px`).toBeLessThanOrEqual(width + 1);
  }
});
