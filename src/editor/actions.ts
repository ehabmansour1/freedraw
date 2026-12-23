/**
 * What can be done to a board. Commands, menus, gestures and tests call these.
 * Every function takes the editor first, works in the space the board is seen
 * in, and is one undo step.
 */
export {
  align, distribute, expandGroups, group, nudge, selectAll, tidy, toggleLock, ungroup, wrapInFrame, type AlignTo,
} from './actions/arrange';
export { contentBox, fitAll, fitSelection, fitWidth, frames, goTo } from './actions/camera';
export { connect, growFrom, quickConnect, type Side } from './actions/connect';
export { duplicate, insertEls, insertScene } from './actions/insert';
export { makeEl } from './actions/make';
export { setStatus, setStyle } from './actions/style';
export { addImage, copy, cut, paste, pasteText } from './clipboard';
