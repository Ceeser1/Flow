'use strict';

const paths = require('./paths');
const { writeJsonAtomic, readJson } = require('@flow/core/jsonFile');
const {
  createSettings, clean, DEFAULTS, EQ_COLORS, CLOUD_COLORS, VISUALIZERS,
} = require('@flow/core/client/settings');

// The settings themselves (defaults, what each may be) are shared with the
// Android app (@flow/core/client/settings); here they are kept in settings.json.
const settings = createSettings({
  // With the .bak a save leaves: a settings.json a power cut damaged does
  // not cost every setting (the server's address, this install's id).
  read: () => readJson(paths.settingsFile()),
  write: (value) => writeJsonAtomic(paths.settingsFile(), value),
});

const {
  load, all, get, set, clientId,
} = settings;

module.exports = { load, all, get, set, clean, clientId, DEFAULTS, EQ_COLORS, CLOUD_COLORS, VISUALIZERS };
