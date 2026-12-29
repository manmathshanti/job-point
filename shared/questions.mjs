// Naukri shows "Skip this question" beside the box for the answer. It is a
// button of the board, not an answer. extension/application-agent.js has a copy
// of this rule, because it cannot load other files.
const skip=/^skip(?: (?:this|the))?(?: questions?)?$/i
export const realOptions=options=>(options||[]).filter(option=>!skip.test(String(option).trim()))
