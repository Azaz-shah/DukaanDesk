const BASE = 'http://localhost:5000/api/v1';
let failures = 0;

async function req(method, path, { token, body, raw } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return raw ? { status: res.status, json, text: JSON.stringify(json) } : { status: res.status, json };
}

function check(name, cond, extra) {
  if (cond) {
    console.log(`PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name}${extra ? ' :: ' + JSON.stringify(extra).slice(0, 400) : ''}`);
  }
}

const stamp = Date.now();

// ---------- public ----------
const unauth = await req('GET', '/stores');
check('1 GET /health', (await req('GET', '/health')).status === 200);
check('auth required -> 401', unauth.status === 401, unauth.json);

const regA = await req('POST', '/auth/register', {
  body: {
    business_name: 'Ali Mart',
    business_type: 'grocery',
    owner_name: 'Ali',
    email: `owner-a-${stamp}@alimart.com`,
    phone: '+923001234567',
    password: 'Str0ngPass!',
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    store_name: 'Main Branch',
    store_code: 'MAIN',
    city: 'Lahore',
  },
});
check('2 POST /auth/register', regA.status === 201 && regA.json.data.access_token, regA.json);

const regB = await req('POST', '/auth/register', {
  body: {
    business_name: 'Zed Store',
    business_type: 'grocery',
    owner_name: 'Zed',
    email: `owner-b-${stamp}@zed.com`,
    phone: '+923009999999',
    password: 'Str0ngPass!',
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    store_name: 'Zed Main',
    store_code: 'ZED',
  },
});

const dup = await req('POST', '/auth/register', {
  body: {
    business_name: 'Dup',
    business_type: 'grocery',
    owner_name: 'Dup',
    email: `owner-a-${stamp}@alimart.com`,
    phone: '+923001234567',
    password: 'Str0ngPass!',
    country: 'PK',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    store_name: 'Dup Main',
    store_code: 'DUP',
  },
});
check('register duplicate email -> 409', dup.status === 409, dup.json);

const unknownField = await req('POST', '/auth/login', {
  body: { username: 'x@y.com', password: 'wrong-pass', extra: 1 },
});
check('unknown field -> 400', unknownField.status === 400, unknownField.json);

const badLogin = await req('POST', '/auth/login', {
  body: { username: `owner-a-${stamp}@alimart.com`, password: 'WrongPass!' },
});
check('3 login wrong password -> 401', badLogin.status === 401, badLogin.json);

const loginA = await req('POST', '/auth/login', {
  body: { username: `owner-a-${stamp}@alimart.com`, password: 'Str0ngPass!' },
});
check('3 POST /auth/login (owner email)', loginA.status === 200 && loginA.json.data.user.role === 'owner', loginA.json);
const tokA = loginA.json.data.access_token;
let refreshA = loginA.json.data.refresh_token;
const tenantA = loginA.json.data.tenant.id;
const storeA = loginA.json.data.stores[0].id;
const otherStoreB = regB.json.data.stores[0].id;

// ---------- auth sessions ----------
const me = await req('GET', '/auth/me', { token: tokA });
check('6 GET /auth/me', me.status === 200 && me.json.data.tenant.id === tenantA, me.json);

const refreshed = await req('POST', '/auth/refresh', { body: { refresh_token: refreshA } });
check('4 POST /auth/refresh rotates', refreshed.status === 200 && refreshed.json.data.refresh_token !== refreshA, refreshed.json);

const reuse = await req('POST', '/auth/refresh', { body: { refresh_token: refreshA } });
check('refresh token reuse -> 401', reuse.status === 401, reuse.json);
refreshA = refreshed.json.data.refresh_token;

// ---------- stores ----------
const stores = await req('GET', '/stores?page=1&limit=20', { token: tokA });
check('10 GET /stores', stores.status === 200 && stores.json.meta.total === 1, stores.json);

const newStore = await req('POST', '/stores', {
  token: tokA,
  body: { name: 'Second Branch', code: 'BR2', city: 'Karachi', phone: '+923001112223' },
});
check('11 POST /stores', newStore.status === 201 && newStore.json.data.code === 'BR2', newStore.json);
const store2 = newStore.json.data.id;

const limit = await req('POST', '/stores', {
  token: tokA,
  body: { name: 'Third Branch', code: 'BR3' },
});
check('plan limit on stores -> 403', limit.status === 403 && limit.json.error.code === 'PLAN_LIMIT_REACHED', limit.json);

const storeDetail = await req('GET', `/stores/${store2}`, { token: tokA });
check('12 GET /stores/:id', storeDetail.status === 200 && storeDetail.json.data.id === store2, storeDetail.json);

const crossTenant = await req('GET', `/stores/${otherStoreB}`, { token: tokA });
check('cross-tenant store -> 404', crossTenant.status === 404, crossTenant.json);

const patched = await req('PATCH', `/stores/${store2}`, {
  token: tokA,
  body: { city: 'Islamabad' },
});
check('13 PATCH /stores/:id', patched.status === 200 && patched.json.data.city === 'Islamabad', patched.json);

const settings = await req('GET', `/stores/${store2}/settings`, { token: tokA });
check('14 GET /stores/:id/settings', settings.status === 200 && settings.json.data.paper_width === 80, settings.json);

const savedSettings = await req('PUT', `/stores/${store2}/settings`, {
  token: tokA,
  body: {
    receipt_header: 'Ali Mart',
    receipt_footer: 'Thanks',
    paper_width: 58,
    tax_inclusive: true,
    allow_negative_stock: false,
    max_cashier_discount_pct: 10.5,
  },
});
check(
  '15 PUT /stores/:id/settings',
  savedSettings.status === 200 && savedSettings.json.data.paper_width === 58 && savedSettings.json.data.max_cashier_discount_pct === 10.5,
  savedSettings.json,
);

const badSettings = await req('PUT', `/stores/${store2}/settings`, {
  token: tokA,
  body: { paper_width: 100, tax_inclusive: true, allow_negative_stock: false, max_cashier_discount_pct: 10 },
});
check('invalid paper_width -> 400', badSettings.status === 400, badSettings.json);

// ---------- users ----------
const staff = await req('POST', '/users', {
  token: tokA,
  body: {
    name: 'Bilal',
    username: `bilal${stamp}`,
    password: 'CashierPass1!',
    role: 'cashier',
    store_ids: [storeA],
    email: `bilal-${stamp}@alimart.com`,
    phone: '+923005556667',
    pin: '1234',
  },
});
check('17 POST /users', staff.status === 201 && staff.json.data.role === 'cashier' && staff.json.data.has_pin, staff.json);
const staffId = staff.json.data.id;

const badStore = await req('POST', '/users', {
  token: tokA,
  body: {
    name: 'Ghost',
    username: `ghost${stamp}`,
    password: 'CashierPass1!',
    role: 'cashier',
    store_ids: [otherStoreB],
  },
});
check('user with foreign store -> 400', badStore.status === 400, badStore.json);

const dupUsername = await req('POST', '/users', {
  token: tokA,
  body: {
    name: 'Bilal 2',
    username: `bilal${stamp}`,
    password: 'CashierPass1!',
    role: 'cashier',
    store_ids: [storeA],
  },
});
check('duplicate username -> 409', dupUsername.status === 409, dupUsername.json);

const users = await req('GET', `/users?q=bilal&role=cashier`, { token: tokA });
check('16 GET /users', users.status === 200 && users.json.meta.total === 1 && users.json.data[0].store_ids.length === 1, users.json);

const userDetail = await req('GET', `/users/${staffId}`, { token: tokA });
check('18 GET /users/:id', userDetail.status === 200 && userDetail.json.data.id === staffId, userDetail.json);

const userPatch = await req('PATCH', `/users/${staffId}`, {
  token: tokA,
  body: { role: 'manager', store_ids: [storeA, store2], name: 'Bilal Khan' },
});
check(
  '19 PATCH /users/:id',
  userPatch.status === 200 && userPatch.json.data.role === 'manager' && userPatch.json.data.store_ids.length === 2,
  userPatch.json,
);

const creds = await req('PUT', `/users/${staffId}/credentials`, {
  token: tokA,
  body: { password: 'NewCashier1!', pin: '9876' },
});
check('20 PUT /users/:id/credentials', creds.status === 200 && creds.json.data.password_changed && creds.json.data.pin_changed, creds.json);

const emptyCreds = await req('PUT', `/users/${staffId}/credentials`, { token: tokA, body: {} });
check('credentials without fields -> 400', emptyCreds.status === 400, emptyCreds.json);

// staff scope
const staffLogin = await req('POST', '/auth/login', {
  body: { username: `bilal${stamp}`, password: 'NewCashier1!' },
});
check('staff login with username + new password', staffLogin.status === 200, staffLogin.json);
const tokStaff = staffLogin.json.data.access_token;

const staffStores = await req('GET', '/stores', { token: tokStaff });
check('manager sees only assigned stores (2)', staffStores.status === 200 && staffStores.json.meta.total === 2, staffStores.json);

const staffCreateStore = await req('POST', '/stores', { token: tokStaff, body: { name: 'Nope', code: 'NOPE' } });
check('manager cannot create store -> 403', staffCreateStore.status === 403, staffCreateStore.json);

const staffUsers = await req('GET', '/users', { token: tokStaff });
check('manager lists staff in scope -> 200', staffUsers.status === 200, staffUsers.json);

const staffCreateUser = await req('POST', '/users', {
  token: tokStaff,
  body: { name: 'X Y', username: `xy${stamp}`, password: 'CashierPass1!', role: 'cashier', store_ids: [storeA] },
});
check('manager cannot create user -> 403', staffCreateUser.status === 403, staffCreateUser.json);

const ownerPatchStaff = await req('PATCH', `/users/${staffId}`, { token: tokA, body: { is_active: false } });
check('deactivate staff', ownerPatchStaff.status === 200 && ownerPatchStaff.json.data.is_active === false, ownerPatchStaff.json);

const inactiveLogin = await req('POST', '/auth/login', {
  body: { username: `bilal${stamp}`, password: 'NewCashier1!' },
});
check('deactivated user cannot log in -> 401', inactiveLogin.status === 401, inactiveLogin.json);

// ---------- password flows ----------
const forgotUnknown = await req('POST', '/auth/forgot-password', { body: { email: `nobody-${stamp}@x.com` } });
const forgotKnown = await req('POST', '/auth/forgot-password', {
  body: { email: `owner-a-${stamp}@alimart.com` },
});
check(
  '8 POST /auth/forgot-password same reply',
  forgotUnknown.status === 200 &&
    forgotKnown.status === 200 &&
    forgotUnknown.json.data.message === forgotKnown.json.data.message,
  { forgotUnknown: forgotUnknown.json, forgotKnown: forgotKnown.json },
);

const changed = await req('POST', '/auth/change-password', {
  token: tokA,
  body: { current_password: 'Str0ngPass!', new_password: 'Ch4ngedPass!' },
});
check('7 POST /auth/change-password', changed.status === 200 && changed.json.data.changed, changed.json);

const oldPassword = await req('POST', '/auth/login', {
  body: { username: `owner-a-${stamp}@alimart.com`, password: 'Str0ngPass!' },
});
check('old password rejected -> 401', oldPassword.status === 401, oldPassword.json);

const relogin = await req('POST', '/auth/login', {
  body: { username: `owner-a-${stamp}@alimart.com`, password: 'Ch4ngedPass!' },
});
check('new password works', relogin.status === 200, relogin.json);
const tokA2 = relogin.json.data.access_token;

const revokedAfterChange = await req('POST', '/auth/refresh', { body: { refresh_token: refreshA } });
check('sessions revoked by password change -> 401', revokedAfterChange.status === 401, revokedAfterChange.json);

const logout = await req('POST', '/auth/logout', {
  token: tokA2,
  body: { refresh_token: relogin.json.data.refresh_token },
});
check('5 POST /auth/logout', logout.status === 200 && logout.json.data.logged_out === true, logout.json);

const logoutTwice = await req('POST', '/auth/logout', {
  token: tokA2,
  body: { refresh_token: relogin.json.data.refresh_token },
});
check('logout is idempotent', logoutTwice.status === 200 && logoutTwice.json.data.logged_out === false, logoutTwice.json);

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
