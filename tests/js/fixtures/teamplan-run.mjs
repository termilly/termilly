// A run whose plan waits for you, shared by the plan's tests.
/** A run whose plan waits for you. */
export function run(over = {}) {
  return {
    id: 'r1', name: 'Notepad export', goal: 'Pages export as <Markdown>', baseBranch: 'main', teamBranch: 'team/notepad-export', check: 'npm test',
    state: 'plan-ready', started: '2026-12-03T14:02:00Z', cost: 0.4, team: { name: 'Full team', costLimit: 15, buildersAtOnce: 2 }, todo: null, alsoTodo: [],
    tasks: [
      { number: 1, title: 'Export a page', details: 'A writer', doneWhen: 'A test passes', files: ['js/notepadexport.js'], role: 'builder', after: [], state: 'planned' },
      { number: 2, title: 'Menu item', details: '', doneWhen: '', files: [], role: 'designer', after: [1], state: 'planned' },
    ],
    members: [{ id: 'orchestrator', role: 'orchestrator', name: 'Orchestrator' }, { id: 'b1', role: 'builder', name: 'Builder 1' }, { id: 'designer', role: 'designer', name: 'Designer' }],
    inbox: [{ id: 'i1', kind: 'plan', forYou: true, answer: null }], messages: [],
    planNote: 'One function both menu items use. Nothing else changes.', planLeftOut: ['Copying pictures'],
    planQuestions: [{ question: 'Remember the last folder?', choices: ['Ask every time', 'Last folder'], recommended: 'Last folder', answer: null }],
    ...over,
  };
}
export const item = { id: 'i1', kind: 'plan' };
