/**
 * Window events the dashboard shell listens for, so a control anywhere in the app (the search
 * dialog, the phone "More" sheet) can open a shell panel without navigating away from the page.
 */

/** Open the team chat panel over the current page. */
export const OPEN_TEAM_CHAT_EVENT = 'exotiq:open-team-chat';

/** Open the global search dialog (the same one ⌘K opens). */
export const OPEN_GLOBAL_SEARCH_EVENT = 'exotiq:open-global-search';

export const requestTeamChat = () => window.dispatchEvent(new Event(OPEN_TEAM_CHAT_EVENT));
export const requestGlobalSearch = () => window.dispatchEvent(new Event(OPEN_GLOBAL_SEARCH_EVENT));
