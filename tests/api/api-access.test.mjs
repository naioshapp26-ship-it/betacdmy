import test from 'node:test';
import assert from 'node:assert/strict';
import { filterBootstrapForViewer, visibleUser } from '../../api-access.js';

const student = { id: 's1', role: 'STUDENT', name: 'Sara', email: 's@x.io', nationalId: '1', phone: '2' };
const teacher = { id: 'i1', role: 'INSTRUCTOR', name: 'Omar', email: 'o@x.io', nationalId: '3', bio: 'bio' };
const data = {
  users: [student, teacher],
  coursePayments: [{ id: 'p1', studentId: 's1', instructorId: 'i1' }, { id: 'p2', studentId: 's2' }],
  instructorPayouts: [{ id: 'o1', instructorId: 'i1' }],
  attendance: [{ userId: 's1' }, { userId: 's2' }],
  certificates: [{ userId: 's1' }, { userId: 's2' }],
  creditTransactions: [{ userId: 's2' }],
  creditRedemptions: [{ userId: 's2' }],
  liveClasses: [{ id: 'l1', hostUrl: 'https://host', joinUrl: 'https://join' }],
  livePlatformConfig: { zoomEnabled: true, zoomClientSecret: 'z', googleSaKey: 'k' }
};

test('anonymous visitors get no personal data or secrets', () => {
  const out = filterBootstrapForViewer(data, undefined);
  const json = JSON.stringify(out);
  for (const leak of ['s@x.io', 'o@x.io', 'Sara', '"nationalId"', 'https://host', '"z"', '"k"']) {
    assert.ok(!json.includes(leak), `leaked ${leak}`);
  }
  assert.equal(out.coursePayments.length, 0);
  assert.equal(out.instructorPayouts.length, 0);
  assert.equal(out.users.find((u) => u.id === 'i1').name, 'Omar');
  assert.equal(out.livePlatformConfig.zoomEnabled, true);
});

test('students see only their own records', () => {
  const out = filterBootstrapForViewer(data, { id: 's1', role: 'STUDENT' });
  assert.deepEqual(out.coursePayments.map((p) => p.id), ['p1']);
  assert.equal(out.attendance.length, 1);
  assert.equal(out.users[0].email, 's@x.io');
});

test('instructors see students without identity numbers, and no secrets', () => {
  const viewer = { id: 'i1', role: 'INSTRUCTOR' };
  assert.equal(visibleUser(student, viewer).email, 's@x.io');
  assert.equal(visibleUser(student, viewer).nationalId, undefined);
  assert.equal(filterBootstrapForViewer(data, viewer).livePlatformConfig.googleSaKey, '');
});

test('admins see everything', () => {
  assert.equal(filterBootstrapForViewer(data, { id: 'a', role: 'admin' }), data);
});
