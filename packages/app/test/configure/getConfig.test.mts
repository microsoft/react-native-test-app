import { deepEqual, match, ok } from "node:assert/strict";
import * as path from "node:path";
import { describe, it } from "node:test";
import { getTemplate as getAndroidTemplate } from "../../android/template.config.mjs";
import {
  getConfig as getConfigActual,
  getPlatformPackage,
} from "../../scripts/configure.mjs";
import type { ConfigureParams, Platform } from "../../scripts/types.ts";
import { templatePath } from "../template.mts";
import { mockParams } from "./mockParams.mts";

describe("getConfig()", () => {
  const gradleWrapperFiles = [
    "gradle/wrapper/gradle-wrapper.jar",
    "gradle/wrapper/gradle-wrapper.properties",
    "gradlew",
    "gradlew.bat",
  ];
  const getConfig: typeof getConfigActual = (params, platform) =>
    getConfigActual({ ...params, templatePath }, platform, true);

  /**
   * Gets the list of dependencies from specified config.
   */
  function getDependencies(
    platform: Platform,
    { targetVersion }: ConfigureParams
  ): string[] | undefined {
    const dependencies = getPlatformPackage(platform, targetVersion);
    return dependencies && Object.keys(dependencies);
  }

  it("returns common scripts and files", () => {
    const params = mockParams();
    const config = getConfig(params, "common");

    deepEqual(Object.keys(config.files).sort(), [
      ".gitignore",
      ".watchmanconfig",
      "babel.config.js",
      "metro.config.js",
      "react-native.config.js",
    ]);
    deepEqual(config.oldFiles, []);
    deepEqual(Object.keys(config.scripts).sort(), ["start"]);
    deepEqual(getDependencies("common", params), []);
  });

  it("returns more common scripts and files when initializing", () => {
    const params = mockParams({ init: true });
    const config = getConfig(params, "common");

    deepEqual(Object.keys(config.files).sort(), [
      ".bundle/config",
      ".gitignore",
      ".watchmanconfig",
      "App.tsx",
      "Gemfile",
      "app.json",
      "babel.config.js",
      "index.js",
      "metro.config.js",
      "package.json",
      "react-native.config.js",
      "tsconfig.json",
    ]);
    deepEqual(config.oldFiles, []);
    deepEqual(Object.keys(config.scripts).sort(), ["start"]);
    deepEqual(getDependencies("common", params), []);
  });

  it("returns Android specific scripts and additional files", () => {
    const params = mockParams();
    const config = getConfig(params, "android");

    deepEqual(Object.keys(config.scripts).sort(), ["android", "build:android"]);
    deepEqual(getDependencies("android", params), []);
    deepEqual(Object.keys(config.files).sort(), [
      "build.gradle",
      "gradle.properties",
      "gradle/wrapper/gradle-wrapper.jar",
      "gradle/wrapper/gradle-wrapper.properties",
      "gradlew",
      "gradlew.bat",
      "settings.gradle",
    ]);
    deepEqual(config.oldFiles, []);

    for (const file of gradleWrapperFiles) {
      deepEqual(config.files[file], {
        source: path.join(templatePath, "android", file),
      });
    }
  });

  it("falls back to the example app's Gradle wrapper without a template", () => {
    const { files } = getAndroidTemplate(mockParams());
    for (const file of gradleWrapperFiles) {
      deepEqual(files[file], {
        source: path.join(".", "example", "android", file),
      });
    }
  });

  it("returns iOS specific scripts and additional files", () => {
    const params = mockParams();
    const config = getConfig(params, "ios");

    deepEqual(Object.keys(config.scripts).sort(), ["build:ios", "ios"]);
    deepEqual(getDependencies("ios", params), []);
    deepEqual(Object.keys(config.files).sort(), ["Podfile"]);
    deepEqual(config.oldFiles.sort(), [
      "Podfile.lock",
      "Pods",
      "Test.xcodeproj",
      "Test.xcworkspace",
    ]);
  });

  it("returns macOS specific scripts and additional files", () => {
    const params = mockParams();
    const config = getConfig(params, "macos");

    deepEqual(Object.keys(config.scripts).sort(), ["build:macos", "macos"]);
    deepEqual(Object.keys(config.files).sort(), ["Podfile"]);
    deepEqual(getDependencies("macos", params), ["react-native-macos"]);
    deepEqual(config.oldFiles.sort(), [
      "Podfile.lock",
      "Pods",
      "Test.xcodeproj",
      "Test.xcworkspace",
    ]);
  });

  it("enables Fabric for macOS starting with 0.83", () => {
    const legacy = getConfig(mockParams({ targetVersion: "0.81" }), "macos");
    const current = getConfig(mockParams({ targetVersion: "0.83" }), "macos");

    match(String(legacy.files["Podfile"]), /:fabric_enabled => false/);
    match(String(current.files["Podfile"]), /:fabric_enabled => true/);
  });

  it("returns Windows specific scripts and additional files", () => {
    const params = mockParams();
    const config = getConfig(params, "windows");

    deepEqual(Object.keys(config.scripts).sort(), ["build:windows", "windows"]);
    deepEqual(getDependencies("windows", params), ["react-native-windows"]);
    deepEqual(Object.keys(config.files).sort(), [".gitignore"]);
    deepEqual(config.oldFiles.sort(), [
      "Test.sln",
      "Test.vcxproj",
      path.join("Test", "Test.vcxproj"),
    ]);
  });

  it("returns external platform specific scripts and additional files", () => {
    const params = mockParams({ packagePath: "example" });
    // @ts-expect-error unsupported platform
    const config = getConfig(params, "web");

    ok(config.files["index.html"]);
    deepEqual(config.oldFiles, ["webpack.config.js"]);
    ok(config.scripts["build:web"]);
    ok(config.dependencies["react-native-web"]);
  });
});
