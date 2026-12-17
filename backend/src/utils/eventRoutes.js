const LEGACY_EVENT_PATH = '/loykrathong';

function getLegacyEventsRedirect(pathname, search = '', appBasePath = '/events') {
  if (!appBasePath || appBasePath === LEGACY_EVENT_PATH) return null;
  if (pathname !== LEGACY_EVENT_PATH && !pathname.startsWith(`${LEGACY_EVENT_PATH}/`)) return null;
  return `${appBasePath}/${search}`;
}

module.exports = { getLegacyEventsRedirect };
