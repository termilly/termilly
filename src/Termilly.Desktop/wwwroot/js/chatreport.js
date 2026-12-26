// @ts-check
// What the agent of a terminal's Chat view last reported: apart from js/chatagent.js, as it needs nothing of the app.

/** This computer's agent's report, or for a paired computer's terminal that computer's; null for none. @param {Pick<Tab, 'agent' | 'virtual'>} tab */
export const chatAgent = tab => tab.agent ?? tab.virtual?.chat?.report ?? null;
