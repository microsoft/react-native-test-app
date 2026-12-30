// Remove this fallback once @rnx-kit/align-deps ships microsoft/rnx-kit#4451.
// The built-in preset is loaded last so its 0.89 profile takes precedence.
const { presets } = require("@rnx-kit/align-deps");
const previous = presets["microsoft/react-native"]["0.88"];
const core = { ...previous.core, version: "^0.89.0" };
const cliVersion = "^21.1.2";

module.exports = {
  0.89: {
    "core-android": core,
    "core-ios": core,
    react: previous.react,
    "safe-area": previous["safe-area"],
    "core/metro-config": {
      ...previous["core/metro-config"],
      version: core.version,
    },
    "babel-preset-react-native": {
      ...previous["babel-preset-react-native"],
      version: core.version,
    },
    "community/cli": { ...previous["community/cli"], version: cliVersion },
    "community/cli-android": {
      ...previous["community/cli-android"],
      version: cliVersion,
    },
    "community/cli-ios": {
      ...previous["community/cli-ios"],
      version: cliVersion,
    },
  },
};
