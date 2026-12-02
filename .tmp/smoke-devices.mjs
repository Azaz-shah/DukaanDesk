const BASE = 'http://localhost:5075/api/v1';
const ROOT = 'http://localhost:5075';
let failures = 0;

async function req(method, path, { token, device, body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(device ? { 'X-Device-Credential': device } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

function check(name, cond, extra) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name}${extra ? ' :: ' + JSON.stringify(extra).slice(0, 500) : ''}`);
  }
}

function decodeJwt(token) {
  const part = token.split('.')[1];
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

const stamp = Date.now();

const reg = await req('POST', '/auth/register', {
  body: {
    business_name: 'Device Test Mart',
    business_type: 'grocery',
    owner_name: 'Device Owner',
    email: `device-owner-${stamp}@example.com`,
    phone: '+923001112233',
    password: 'Str0ngPass!',
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    store_name: 'Main Branch',
    store_code: 'MAIN',
  },
});
check('register owner', reg.status === 201 && reg.json?.data?.access_token, reg.json);
const token = reg.json.data.access_token;
const storeId = reg.json.data.store_ids[0];
const tenantId = reg.json.data.tenant.id;

// ---------- devices ----------
const act1 = await req('POST', '/devices/activate', {
  token,
  body: {
    store_id: storeId,
    device_uid: `PC-${stamp}-1`,
    name: 'Counter 1',
    platform: 'windows',
    app_version: '1.0.0',
    os_version: 'Windows 11',
  },
});
check(
  '21 activate device -> 201 D01 + credential + license',
  act1.status === 201 &&
    act1.json?.data?.device?.device_code === 'D01' &&
    act1.json?.data?.device_credential &&
    act1.json?.data?.license,
  act1.json,
);
const cred1 = act1.json?.data?.device_credential;
const device1Id = act1.json?.data?.device?.id;

const claims = act1.json?.data?.license ? decodeJwt(act1.json.data.license) : {};
check(
  'license claims (tenant, device, store, plan, expiry)',
  claims.typ === 'license' &&
    claims.tenant_id === tenantId &&
    claims.device_id === device1Id &&
    claims.store_id === storeId &&
    claims.plan_code === 'STR' &&
    new Date(claims.expires_at).getTime() > Date.now() &&
    claims.subscription_period_end,
  claims,
);

const actDup = await req('POST', '/devices/activate', {
  token,
  body: {
    store_id: storeId,
    device_uid: `PC-${stamp}-1`,
    name: 'Counter 1 again',
    platform: 'windows',
    app_version: '1.0.0',
  },
});
check('activate same device_uid -> 409', actDup.status === 409, actDup.json);

const actBad = await req('POST', '/devices/activate', {
  token,
  body: {
    store_id: storeId,
    device_uid: `PC-${stamp}-bad`,
    name: 'Counter bad',
    platform: 'windows',
    app_version: '1.0.0',
    unexpected: true,
  },
});
check('activate rejects unknown field -> 400', actBad.status === 400, actBad.json);

const list1 = await req('GET', '/devices', { token });
check(
  '22 list devices -> 1 device',
  list1.status === 200 && Array.isArray(list1.json.data) && list1.json.data.length === 1,
  list1.json,
);

const hb = await req('POST', '/devices/heartbeat', {
  device: cred1,
  body: { app_version: '1.0.1', pending_count: 3, device_time: new Date().toISOString() },
});
check(
  '25 heartbeat with device credential -> 200',
  hb.status === 200 && hb.json?.data?.app_version === '1.0.1' && hb.json?.data?.server_time,
  hb.json,
);
check(
  '25 heartbeat clock skew is near zero',
  Math.abs(hb.json?.data?.clock_skew_seconds ?? 999) <= 60,
  hb.json,
);

const hbNoAuth = await req('POST', '/devices/heartbeat', {
  body: { app_version: '1.0.1', pending_count: 0, device_time: new Date().toISOString() },
});
check('25 heartbeat without credential -> 401', hbNoAuth.status === 401, hbNoAuth.json);

const hbUserToken = await req('POST', '/devices/heartbeat', {
  token,
  body: { app_version: '1.0.1', pending_count: 0, device_time: new Date().toISOString() },
});
check('25 heartbeat rejects a user token -> 401', hbUserToken.status === 401, hbUserToken.json);

const refresh = await req('POST', '/license/refresh', {
  device: cred1,
  body: { app_version: '1.0.1' },
});
check(
  '26 license refresh -> active license',
  refresh.status === 200 &&
    refresh.json?.data?.status === 'active' &&
    typeof refresh.json?.data?.license === 'string',
  refresh.json,
);

const rename = await req('PATCH', `/devices/${device1Id}`, {
  token,
  body: { name: 'Counter One' },
});
check(
  '23 rename device -> 200',
  rename.status === 200 && rename.json?.data?.name === 'Counter One',
  rename.json,
);

// plan limit: Starter allows 2 devices, so a third one is refused.
const act2 = await req('POST', '/devices/activate', {
  token,
  body: {
    store_id: storeId,
    device_uid: `PC-${stamp}-2`,
    name: 'Counter 2',
    platform: 'windows',
    app_version: '1.0.0',
  },
});
check(
  'activate second device -> 201 D02',
  act2.status === 201 && act2.json?.data?.device?.device_code === 'D02',
  act2.json,
);
const cred2 = act2.json?.data?.device_credential;
const device2Id = act2.json?.data?.device?.id;

const act3 = await req('POST', '/devices/activate', {
  token,
  body: {
    store_id: storeId,
    device_uid: `PC-${stamp}-3`,
    name: 'Counter 3',
    platform: 'windows',
    app_version: '1.0.0',
  },
});
check(
  'plan device limit -> 403 PLAN_LIMIT_REACHED',
  act3.status === 403 && act3.json?.error?.code === 'PLAN_LIMIT_REACHED',
  act3.json,
);

const block = await req('PATCH', `/devices/${device2Id}`, {
  token,
  body: { status: 'blocked' },
});
check('23 block device -> 200 blocked', block.status === 200 && block.json?.data?.status === 'blocked', block.json);

const hbBlocked = await req('POST', '/devices/heartbeat', {
  device: cred2,
  body: { app_version: '1.0.0', pending_count: 0, device_time: new Date().toISOString() },
});
check('blocked device heartbeat -> 403', hbBlocked.status === 403, hbBlocked.json);

const blockedLicense = await req('POST', '/license/refresh', {
  device: cred2,
  body: { app_version: '1.0.0' },
});
check('blocked device license -> 403', blockedLicense.status === 403, blockedLicense.json);

const unblock = await req('PATCH', `/devices/${device2Id}`, {
  token,
  body: { status: 'active' },
});
check('unblock device -> 200 active', unblock.status === 200 && unblock.json?.data?.status === 'active', unblock.json);

const removed = await req('DELETE', `/devices/${device1Id}`, { token });
check(
  '24 remove device -> 200 removed',
  removed.status === 200 && removed.json?.data?.status === 'removed',
  removed.json,
);
const hbRemoved = await req('POST', '/devices/heartbeat', {
  device: cred1,
  body: { app_version: '1.0.1', pending_count: 0, device_time: new Date().toISOString() },
});
check('removed device heartbeat -> 401', hbRemoved.status === 401, hbRemoved.json);

const list2 = await req('GET', '/devices', { token });
check('22 removed device hidden from list', list2.status === 200 && list2.json.data.length === 1, list2.json);

const reactivate = await req('POST', '/devices/activate', {
  token,
  body: {
    store_id: storeId,
    device_uid: `PC-${stamp}-1`,
    name: 'Counter 1 rebuilt',
    platform: 'windows',
    app_version: '1.0.0',
  },
});
check(
  'removed device can be activated again with the same code',
  reactivate.status === 201 && reactivate.json?.data?.device?.device_code === 'D01',
  reactivate.json,
);

// ---------- subscription ----------
const sub = await req('GET', '/subscription', { token });
check(
  '27 subscription overview (plan + usage)',
  sub.status === 200 &&
    sub.json?.data?.plan?.code === 'STR' &&
    sub.json?.data?.usage?.devices === 2 &&
    typeof sub.json?.data?.days_remaining === 'number',
  sub.json,
);

const plans = await req('GET', '/subscription/plans', { token });
check(
  '28 plans -> at least 2',
  plans.status === 200 && Array.isArray(plans.json.data) && plans.json.data.length >= 2,
  plans.json,
);
const growth = plans.json.data.find((plan) => plan.code === 'GRW');

const emptyPayments = await req('GET', '/subscription/payments', { token });
check(
  '29 payments list starts empty with meta',
  emptyPayments.status === 200 &&
    emptyPayments.json?.meta?.total === 0 &&
    emptyPayments.json?.meta?.limit === 20,
  emptyPayments.json,
);

const badPlan = await req('POST', '/subscription/payments', {
  token,
  body: {
    plan_id: '00000000-0000-4000-8000-000000000000',
    amount_minor: 490000,
    method: 'bank',
    reference: `TRX-${stamp}-x`,
    paid_at: new Date().toISOString(),
  },
});
check('30 payment for unknown plan -> 422', badPlan.status === 422, badPlan.json);

const payment = await req('POST', '/subscription/payments', {
  token,
  body: {
    plan_id: growth.id,
    amount_minor: 490000,
    method: 'bank',
    reference: `TRX-${stamp}-1`,
    paid_at: new Date().toISOString(),
    notes: 'Paid from business account',
  },
});
check(
  '30 submit manual payment -> 201 pending',
  payment.status === 201 &&
    payment.json?.data?.status === 'pending' &&
    payment.json?.data?.amount_minor === 490000 &&
    payment.json?.data?.plan_code === 'GRW',
  payment.json,
);

const duplicate = await req('POST', '/subscription/payments', {
  token,
  body: {
    plan_id: growth.id,
    amount_minor: 490000,
    method: 'bank',
    reference: `TRX-${stamp}-1`,
    paid_at: new Date().toISOString(),
  },
});
check('30 duplicate payment reference -> 409', duplicate.status === 409, duplicate.json);

const payments = await req('GET', '/subscription/payments', { token });
check(
  '29 payment history -> 1 row',
  payments.status === 200 && payments.json?.meta?.total === 1 && payments.json.data[0].status === 'pending',
  payments.json,
);

// ---------- roles ----------
const cashier = await req('POST', '/users', {
  token,
  body: {
    name: 'Cashier One',
    username: `cashier${stamp}`,
    password: 'Str0ngPass!',
    role: 'cashier',
    store_ids: [storeId],
  },
});
check('create cashier -> 201', cashier.status === 201, cashier.json);

const cashierLogin = await req('POST', '/auth/login', {
  body: { username: `cashier${stamp}`, password: 'Str0ngPass!' },
});
check('cashier login', cashierLogin.status === 200 && cashierLogin.json?.data?.access_token, cashierLogin.json);
const cashierToken = cashierLogin.json?.data?.access_token;

const cashierDevices = await req('GET', '/devices', { token: cashierToken });
check('cashier cannot list devices -> 403', cashierDevices.status === 403, cashierDevices.json);

const cashierActivate = await req('POST', '/devices/activate', {
  token: cashierToken,
  body: {
    store_id: storeId,
    device_uid: `PC-${stamp}-cashier`,
    name: 'Cashier PC',
    platform: 'windows',
    app_version: '1.0.0',
  },
});
check('cashier cannot activate a device -> 403', cashierActivate.status === 403, cashierActivate.json);

const cashierSub = await req('GET', '/subscription', { token: cashierToken });
check('cashier cannot read subscription -> 403', cashierSub.status === 403, cashierSub.json);

// ---------- swagger ----------
const docs = await fetch(`${ROOT}/api/docs-json`);
const spec = await docs.json();
const operations = Object.values(spec.paths ?? {}).reduce(
  (count, path) => count + Object.keys(path).length,
  0,
);
check('swagger lists 30 operations', operations === 30, operations);
for (const path of [
  '/api/v1/devices/activate',
  '/api/v1/devices',
  '/api/v1/devices/{id}',
  '/api/v1/devices/heartbeat',
  '/api/v1/license/refresh',
  '/api/v1/subscription',
  '/api/v1/subscription/plans',
  '/api/v1/subscription/payments',
]) {
  check(`swagger path ${path}`, Boolean(spec.paths?.[path]), Object.keys(spec.paths ?? {}));
}

const docsHtml = await (await fetch(`${ROOT}/api/docs`)).text();
check(
  'swagger page forces the light layout',
  docsHtml.includes('prefers-color-scheme') &&
    docsHtml.includes('nativeMatchMedia') &&
    !docsHtml.includes('MutationObserver'),
);

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
