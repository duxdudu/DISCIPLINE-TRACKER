const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Fix for Windows "Failed to start watch mode" error.
// Limits watched folders to just the project root, preventing
// the watcher from trying to watch the entire node_modules tree.
config.watchFolders = [path.resolve(__dirname)];

module.exports = config;
