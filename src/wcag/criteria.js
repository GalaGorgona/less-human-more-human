// The 55 success criteria of WCAG 2.2 at levels A and AA (4.1.1 Parsing is obsolete and left out).
// Used by the manual checks now and by the coverage matrix later (CLAUDE.md, sections 7 and 10.4).
export const CRITERIA_A = [
  '1.1.1', '1.2.1', '1.2.2', '1.2.3', '1.3.1', '1.3.2', '1.3.3', '1.4.1', '1.4.2',
  '2.1.1', '2.1.2', '2.1.4', '2.2.1', '2.2.2', '2.3.1', '2.4.1', '2.4.2', '2.4.3', '2.4.4',
  '2.5.1', '2.5.2', '2.5.3', '2.5.4', '3.1.1', '3.2.1', '3.2.2', '3.2.6', '3.3.1', '3.3.2', '3.3.7', '4.1.2',
];
export const CRITERIA_AA = [
  '1.2.4', '1.2.5', '1.3.4', '1.3.5', '1.4.3', '1.4.4', '1.4.5', '1.4.10', '1.4.11', '1.4.12', '1.4.13',
  '2.4.5', '2.4.6', '2.4.7', '2.4.11', '2.5.7', '2.5.8', '3.1.2', '3.2.3', '3.2.4', '3.3.3', '3.3.4', '3.3.8', '4.1.3',
];
export const CRITERIA = [...CRITERIA_A, ...CRITERIA_AA];

// How much of each criterion an automatic engine can check (CLAUDE.md, section 7, column "Auto"): 'yes', 'partial'; the rest is 'no'.
export const AUTOMATION = {
  '3.1.1': 'yes', '4.1.2': 'yes',
  '2.4.1': 'partial', '2.4.2': 'partial', '1.4.3': 'partial', '1.3.1': 'partial', '1.1.1': 'partial', '2.4.4': 'partial',
  '2.5.3': 'partial', '2.5.8': 'partial', '3.3.2': 'partial', '1.3.5': 'partial',
};
export const levelOf = (id) => (CRITERIA_A.includes(id) ? 'A' : 'AA');
