/*
 * TrollSpeed for Jinsb — source-template implementation.
 *
 * Runtime: Jinsb's documented SpringBoard JavaScript source API.
 * Network counters: traffic() -> [receivedBytes, sentBytes].
 * UI: adds a non-interactive UILabel inside the active status-bar window.
 *
 * This is an experimental first port. It intentionally does not implement
 * TrollSpeed's native FPS sampler, draggable/touch focus mode, or screenshot-
 * exclusion container because those depend on native APIs not exposed by the
 * documented source-template interface.
 */
(function () {
  "use strict";

  const OVERLAY_TAG = 1414677315; // 'TSPD'
  const LABEL_TAG = 1414677316;
  const BAR_CLASSES = ["UIStatusBar", "_UIStatusBar", "UIStatusBar_Modern"];
  const WINDOW_CLASSES = ["UIStatusBarWindow", "_UIStatusBarWindow", "SBStatusBarWindow"];

  let enabled = true;
  let timerStop = null;
  let previousTraffic = null;
  let previousTime = 0;
  let hostWindow = null;
  let pillView = null;
  let speedLabel = null;
  let missingHostLogged = false;
  let config = {};

  function readConfig() {
    config = {
      incomingOnly: !!pref("incomingOnly"),
      bitsPerSecond: !!pref("bitsPerSecond"),
      arrowPrefixes: !!pref("arrowPrefixes"),
      largeFont: !!pref("largeFont"),
      invertedAppearance: !!pref("invertedAppearance"),
      followLandscape: !!pref("followLandscape"),
      alignment: clampNumber(pref("alignment"), 0, 2, 1),
      useCustomFontSize: !!pref("useCustomFontSize"),
      fontSize: clampNumber(pref("fontSize"), 8, 12, 9),
      offsetX: clampNumber(pref("offsetX"), -100, 100, 0),
      offsetY: clampNumber(pref("offsetY"), -50, 100, 0),
      updateInterval: clampNumber(pref("updateInterval"), 0.5, 2, 1)
    };
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function firstObject(collection) {
    if (!collection) return null;
    try {
      if (typeof collection.length === "number") return collection.length ? collection[0] : null;
      const count = collection.count();
      return count > 0 ? collection.objectAtIndex_(0) : null;
    } catch (_) {
      return null;
    }
  }

  function firstViewOf(classes) {
    for (let i = 0; i < classes.length; i++) {
      try {
        const found = firstObject(views(classes[i]));
        if (found) return { view: found, className: classes[i] };
      } catch (_) {}
    }
    return null;
  }

  function getStatusBarContext() {
    const status = firstViewOf(BAR_CLASSES);
    if (status) {
      try {
        const win = status.view.window();
        if (win) return { window: win, statusBar: status.view, statusBarClass: status.className };
      } catch (_) {}
    }

    const window = firstViewOf(WINDOW_CLASSES);
    if (window) return { window: window.view, statusBar: null, statusBarClass: null };
    return null;
  }

  function rectArray(value) {
    if (!value) return null;
    try {
      if (typeof value.length === "number" && value.length >= 4) {
        return [Number(value[0]), Number(value[1]), Number(value[2]), Number(value[3])];
      }
    } catch (_) {}
    return null;
  }

  function getStatusBarRect(context, windowBounds) {
    if (context.statusBar) {
      try {
        const localBounds = context.statusBar.bounds();
        const converted = context.statusBar.convertRect_toView_(localBounds, context.window);
        const r = rectArray(converted);
        if (r && r[3] > 0) return r;
      } catch (_) {}
      try {
        const r = rectArray(context.statusBar.frame());
        if (r && r[3] > 0) return r;
      } catch (_) {}
    }
    // Fallback for builds where Jinsb exposes the status-bar window but not
    // the status-bar view. Safe-area height varies by device; 54 pt is a
    // conservative starting point and must be checked on the target device.
    return [0, 0, windowBounds[2], Math.min(54, windowBounds[3])];
  }

  function makeOverlay(window) {
    try {
      let pill = window.viewWithTag_(OVERLAY_TAG);
      if (!pill) {
        pill = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]);
        pill.setTag_(OVERLAY_TAG);
        pill.setUserInteractionEnabled_(false);
        pill.setClipsToBounds_(true);
        window.addSubview_(pill);
      }

      let label = pill.viewWithTag_(LABEL_TAG);
      if (!label) {
        label = cls("UILabel").alloc().initWithFrame_([0, 0, 1, 1]);
        label.setTag_(LABEL_TAG);
        label.setBackgroundColor_(cls("UIColor").clearColor());
        label.setTextAlignment_(1);
        label.setNumberOfLines_(2);
        label.setAdjustsFontSizeToFitWidth_(true);
        label.setMinimumScaleFactor_(0.7);
        pill.addSubview_(label);
      }

      return { pill: pill, label: label };
    } catch (e) {
      log("TrollSpeed: could not create status-bar overlay: " + String(e));
      return null;
    }
  }

  function formatRate(bytesPerSecond) {
    if (config.bitsPerSecond) {
      const bits = Math.max(0, bytesPerSecond * 8);
      if (bits < 1000) return "0 b/s";
      if (bits < 1000000) return Math.round(bits / 1000) + " Kb/s";
      if (bits < 1000000000) return (bits / 1000000).toFixed(2) + " Mb/s";
      return (bits / 1000000000).toFixed(2) + " Gb/s";
    }

    const value = Math.max(0, bytesPerSecond);
    if (value < 1024) return "0 KB/s";
    if (value < 1024 * 1024) return Math.round(value / 1024) + " KB/s";
    if (value < 1024 * 1024 * 1024) return (value / (1024 * 1024)).toFixed(2) + " MB/s";
    return (value / (1024 * 1024 * 1024)).toFixed(2) + " GB/s";
  }

  function buildText(uploadRate, downloadRate) {
    const upPrefix = config.arrowPrefixes ? "↑" : "▲";
    const downPrefix = config.arrowPrefixes ? "↓" : "▼";
    const download = downPrefix + " " + formatRate(downloadRate);
    if (config.incomingOnly) return download;

    const upload = upPrefix + " " + formatRate(uploadRate);
    if (config.alignment === 1) return download + "    " + upload;
    return upload + "\n" + download;
  }

  function applyStyle(text) {
    if (!pillView || !speedLabel) return;
    const size = config.useCustomFontSize ? config.fontSize : (config.largeFont ? 10 : 9);
    const UIColor = cls("UIColor");
    const UIFont = cls("UIFont");

    speedLabel.setText_(text);
    speedLabel.setTextColor_(config.invertedAppearance ? UIColor.blackColor() : UIColor.whiteColor());
    speedLabel.setTextAlignment_(config.alignment === 0 ? 0 : (config.alignment === 2 ? 2 : 1));

    let font = null;
    try { font = UIFont.monospacedDigitSystemFontOfSize_weight_(size, 0); } catch (_) {}
    if (!font) font = UIFont.systemFontOfSize_(size);
    speedLabel.setFont_(font);

    pillView.setBackgroundColor_(config.invertedAppearance
      ? UIColor.colorWithWhite_alpha_(1, 0.88)
      : UIColor.colorWithWhite_alpha_(0, 0.42));
    pillView.setAlpha_(config.invertedAppearance ? 0.96 : 0.86);
    try { pillView.layer().setCornerRadius_(config.largeFont ? 5 : 4.5); } catch (_) {}
  }

  function layoutOverlay(context) {
    const bounds = rectArray(context.window.bounds());
    if (!bounds || bounds[2] <= 0 || bounds[3] <= 0) return false;

    const landscape = bounds[2] > bounds[3];
    if (landscape && !config.followLandscape) {
      pillView.setHidden_(true);
      return true;
    }

    const statusRect = getStatusBarRect(context, bounds);
    const twoLines = !config.incomingOnly && config.alignment !== 1;
    const size = config.useCustomFontSize ? config.fontSize : (config.largeFont ? 10 : 9);
    const text = speedLabel.text() || "";
    const longestLine = String(text).split("\n").reduce((a, b) => Math.max(a, b.length), 0);
    const width = Math.min(bounds[2] - 16, Math.max(94, longestLine * size * 0.61 + 20));
    const height = twoLines ? Math.max(28, size * 2 + 12) : Math.max(19, size + 10);

    let x = 8;
    if (config.alignment === 1) x = (bounds[2] - width) / 2;
    if (config.alignment === 2) x = bounds[2] - width - 8;
    x += config.offsetX;
    x = Math.max(0, Math.min(bounds[2] - width, x));

    let y = statusRect[1] + statusRect[3] + 1 + config.offsetY;
    y = Math.max(0, Math.min(bounds[3] - height, y));

    pillView.setFrame_([x, y, width, height]);
    speedLabel.setFrame_([6, 1, Math.max(1, width - 12), Math.max(1, height - 2)]);
    pillView.setHidden_(false);
    return true;
  }

  function update() {
    if (!enabled) return;
    try {
      const context = getStatusBarContext();
      if (!context) {
        if (!missingHostLogged) {
          log("TrollSpeed: no known UIStatusBar / UIStatusBarWindow found. Check class names on this iOS build.");
          missingHostLogged = true;
        }
        return;
      }
      missingHostLogged = false;

      if (hostWindow !== context.window || !pillView || !speedLabel) {
        hostWindow = context.window;
        const created = makeOverlay(hostWindow);
        if (!created) return;
        pillView = created.pill;
        speedLabel = created.label;
      }

      const counters = traffic();
      if (!counters || counters.length < 2) {
        log("TrollSpeed: traffic() did not return [received, sent].");
        return;
      }

      const now = new Date().getTime();
      const rx = Math.max(0, Number(counters[0]) || 0);
      const tx = Math.max(0, Number(counters[1]) || 0);
      let downloadRate = 0;
      let uploadRate = 0;

      if (previousTraffic !== null && previousTime > 0) {
        const elapsed = Math.max(0.1, (now - previousTime) / 1000);
        downloadRate = Math.max(0, rx - previousTraffic[0]) / elapsed;
        uploadRate = Math.max(0, tx - previousTraffic[1]) / elapsed;
      }

      previousTraffic = [rx, tx];
      previousTime = now;
      const text = buildText(uploadRate, downloadRate);
      applyStyle(text);
      layoutOverlay(context);
    } catch (e) {
      log("TrollSpeed: update failed: " + String(e));
    }
  }

  function stopTimer() {
    if (timerStop) {
      try { timerStop(); } catch (_) {}
      timerStop = null;
    }
  }

  function startTimer() {
    stopTimer();
    previousTraffic = null;
    previousTime = 0;
    update();
    timerStop = every(config.updateInterval, update);
  }

  readConfig();
  startTimer();

  onPrefs(function () {
    readConfig();
    startTimer();
  });

  onSwitch(function (on) {
    enabled = !!on;
    if (enabled) {
      startTimer();
    } else {
      stopTimer();
      if (pillView) pillView.setHidden_(true);
    }
  });

  log("TrollSpeed for Jinsb loaded — experimental source port v0.1.0");
})();

