import test from 'node:test';
import assert from 'node:assert/strict';
import { inferFacultyGroup, facultyGroup, groupFaculty } from '../src/facultyGroups.js';

test('roles from the ERP staff list land in the right group', () => {
  const cases = {
    'Founder,Sainik & Navodaya Faculty': 'leadership',
    'Co Founder & Foundation Faculty': 'leadership',
    'Vice Principal': 'leadership',
    'Head of Department - Mathematics': 'hod',
    'HOD English': 'hod',
    'Navodaya Incharge': 'incharge',
    'Sainik Incharge': 'incharge',
    'Foundation Incharge': 'incharge',
    'Navodaya Faculty': 'faculty',
    'House Master cum Sainik Faculty': 'faculty',
    'House Mistress': 'hostel',
    'Hostel Superintendent': 'hostel',
    'Receptionist': 'office',
    'Computer Staffs': 'office',
    'Security': 'office',
    'Manager': 'office',
    '': 'faculty',
  };
  for (const [role, want] of Object.entries(cases)) assert.equal(inferFacultyGroup(role), want, role);
});

test('a category set by hand wins over the role words', () => {
  assert.equal(facultyGroup({ role: 'Navodaya Faculty', category: 'hod' }), 'hod');
  assert.equal(facultyGroup({ role: 'Navodaya Incharge', category: '' }), 'incharge');
  assert.equal(facultyGroup({ role: 'Navodaya Incharge', category: 'nonsense' }), 'incharge');
});

test('groups come in order and leaders are founder, co-founder, principal, VP', () => {
  const rows = [
    { name: 'T', role: 'Navodaya Faculty' },
    { name: 'VP', role: 'Vice Principal' },
    { name: 'I', role: 'Sainik Incharge' },
    { name: 'CF', role: 'Co Founder & Foundation Faculty' },
    { name: 'F', role: 'Founder' },
    { name: 'H', role: 'Head of Department - English' },
  ];
  const g = groupFaculty(rows);
  assert.deepEqual(g.map((x) => x.key), ['leadership', 'hod', 'incharge', 'faculty']);
  assert.deepEqual(g[0].members.map((m) => m.name), ['F', 'CF', 'VP']);
});
