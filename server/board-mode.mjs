// How the job boards with an account are connected:
//   profile-links  the page only links to the boards
//   waypoint       the online Job Point with its Helper, or a browser window of Job Point's own
//   helper         Job Point on one computer, with the Helper in the same Chrome
export const boardMode=process.env.WAYPOINT_BOARD_MODE||'helper'
export const localHelper=process.env.WAYPOINT_CLOUD!=='1'&&boardMode==='helper'
