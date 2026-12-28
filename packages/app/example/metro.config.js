const { makeMetroConfig } = require("@rnx-kit/metro-config");
const config = makeMetroConfig({
  transformer: {
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: false,
        inlineRequires: false,
      },
    }),
  },
});

// Metro 0.88 uses virtual runtime modules. Older @rnx-kit/metro-config
// versions add the empty module's directory even when it isn't a path.
config.watchFolders = config.watchFolders.filter(
  (folder) => !folder.startsWith("metro:")
);

module.exports = config;
