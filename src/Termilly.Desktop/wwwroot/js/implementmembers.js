// @ts-check
// Implement's builder and reviewers are team members (Settings › Teams › Team members): which can be picked where the
// work goes, a member as the agent, model and effort it runs, and what it's told besides its task. Pure
// (tests/js/implementmembers.test.mjs).

// The shapes are teamstate.js's TeamMember and RoleTexts, written here so the setup's rules needn't load the teams' state.
/** @typedef {{ id: string, name: string, role: string, agent: string, model: string, effort: string, instructions?: string | null }} TeamMember */
/** @typedef {{ role: string, current: { text: string } }} RoleTexts */
/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */

/** A member as the pick a run takes. @param {TeamMember} member @returns {AgentPick} */
export const pickOfMember = member => ({ agent: member.agent, model: member.model, effort: member.effort, member: member.id });

/**
 * The members whose agent there is where the work goes, those doing the job first.
 * @template {TeamMember} M
 * @param {readonly M[]} members
 * @param {readonly string[]} agents
 * @param {string} role what they're picked for: TEAM_ROLE.builder or TEAM_ROLE.reviewer
 */
export function membersFor(members, agents, role) {
  const there = members.filter(m => agents.includes(m.agent));
  return [...there.filter(m => m.role === role), ...there.filter(m => m.role !== role)];
}

/**
 * The member a saved pick is: the one it names while it's there, else, for a pick saved before there were members, one
 * running the same agent, model and effort. Null when there's none.
 * @template {TeamMember} M
 * @param {Partial<AgentPick> | null | undefined} pick
 * @param {readonly M[]} there the members that can be picked
 * @returns {M | null}
 */
export function memberOf(pick, there) {
  if (!pick) return null;
  // '' is a builder left unpicked: it stays so, not matched to another member by its agent.
  if (typeof pick.member === 'string') return there.find(m => m.id === pick.member) ?? null;
  return there.find(m => m.agent === pick.agent && m.model === (pick.model ?? '') && m.effort === (pick.effort ?? '')) ?? null;
}

/**
 * What a member is told besides its task: what you wrote for it, else ours for its role.
 * @param {TeamMember | null | undefined} member
 * @param {readonly RoleTexts[]} roles
 */
export const rulesOf = (member, roles) => (member ? (member.instructions ?? roles.find(r => r.role === member.role)?.current.text ?? '').trim() : '');

/**
 * A plan with what its members are told, as they are when it starts: a change to a member later reaches the next run.
 * @template {{ member?: string, crew?: { member?: string }[] }} P
 * @param {P} plan
 * @param {readonly TeamMember[]} members
 * @param {readonly RoleTexts[]} roles
 * @returns {P & { rules?: string }}
 */
export function withRules(plan, members, roles) {
  const told = (/** @type {string | undefined} */ id) => { const rules = rulesOf(members.find(m => m.id === id), roles); return rules ? { rules } : {}; };
  return { ...plan, ...told(plan.member), ...(plan.crew ? { crew: plan.crew.map(r => ({ ...r, ...told(r.member) })) } : {}) };
}
