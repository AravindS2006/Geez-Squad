import { expect, it } from 'vitest';
import { operationsSchema, demoOperations } from '../src/lib/studio-operations';
import { teamProfiles } from '../src/lib/showcase';
const staff = {
  action: 'staff',
  name: 'Studio Coach',
  role: 'Trainer',
  status: 'active',
  email: '',
  phone: '',
  specialty: '',
};
it.each([
  '9999999999',
  '99999999999',
  '9999999991',
  '1234567890',
  '9876543210',
  '8989898989',
  '9876598765',
  '5234567890',
  '879354620',
  '87935462018',
  '8b93546201',
])('rejects %s for either mobile', (phone) => {
  for (const field of ['phone', 'emergencyPhone'])
    expect(operationsSchema.safeParse({ ...staff, [field]: phone }).success).toBe(false);
});
it('accepts optional valid contacts and rejects invalid dates and gender', () => {
  expect(operationsSchema.safeParse(staff).success).toBe(true);
  expect(
    operationsSchema.safeParse({
      ...staff,
      phone: '8362941750',
      gender: 'Female',
      emergencyPhone: '7894316025',
    }).success,
  ).toBe(true);
  for (const bad of [
    { gender: 'test' },
    { birthDate: '2999-01-01' },
    { birthDate: '2000-01-01', joinedOn: '1999-01-01' },
  ])
    expect(operationsSchema.safeParse({ ...staff, ...bad }).success).toBe(false);
});
it('shows real built-ins once and keeps drafts identifiable', () => {
  const [first] = demoOperations().profiles;
  const profiles = teamProfiles([
    { name: first.name, role: 'Coach', id: 'custom', tags: [], kind: 'coach', published: false },
  ]);
  expect(profiles.filter((p) => p.name === first.name)).toEqual([
    expect.objectContaining({ key: 'entry:custom', published: false }),
  ]);
});
