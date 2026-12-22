// @ts-check
// Many To do tasks at once, in words (js/todopanel.js).

/** How many tasks, in words. @param {number} count */
export const tasksWord = count => (count === 1 ? 'one task' : `${count} tasks`);
