/*
 * Walk controls for RealEVR tours: a thumb joystick, a small tool bar and W A S D keys.
 * Loaded by tour-app.js (never by the per-tour page), so every tour gets it at once. If this
 * file fails to load, the tour still works by dragging and tapping rooms.
 *
 * A 360 photo has one standing point, so "walking" here means: push forward to move closer, and
 * keep pushing to step through the door you are facing (or into the next room when no door is
 * connected there). Pull back to step back, then keep pulling for the previous room.
 */
(function () {
  'use strict';

  var DEAD_ZONE = 0.14;
  var TURN_SPEED = 1.5; // radians a second at full tilt
  var MOVE_SPEED = 55; // zoom levels a second at full tilt
  var CLOSE_ENOUGH = 55; // zoom level at which pushing on means "go through"
  var PUSH_SECONDS = 0.7; // how long to keep pushing before we go
  var SETTLE_MS = 1700; // ignore pushes while the next room opens
  var DOOR_CONE = Math.PI / 4; // a door this close to the line of sight is the one you mean
  var KEYS = { w: [0, 1], s: [0, -1], a: [-1, 0], d: [1, 0] };

  function shapeAxis(value) {
    var size = Math.abs(value);
    if (size < DEAD_ZONE) return 0;
    var eased = Math.pow((size - DEAD_ZONE) / (1 - DEAD_ZONE), 1.5);
    return value < 0 ? -eased : eased;
  }

  function angleBetween(a, b) {
    return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  }

  /** The door nearest the line of sight, or null when none is in front. Yaws in links are degrees. */
  function doorAhead(links, yaw) {
    return links.reduce(function (best, link) {
      var off = angleBetween(link.yaw * Math.PI / 180, yaw);
      return off <= DOOR_CONE && (!best || off < best.off) ? { link: link, off: off } : best;
    }, null);
  }

  var ICONS = {
    motion: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3.5 8a8 8 0 0 0 0 8M20.5 8a8 8 0 0 1 0 8"/>',
    vr: '<path d="M4 7h16a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 20 17h-4l-2.2-2.6a2.4 2.4 0 0 0-3.6 0L8 17H4a1.5 1.5 0 0 1-1.5-1.5v-7A1.5 1.5 0 0 1 4 7z"/>',
    help: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'
  };

  function toolButton(icon, label, onClick) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'tc-btn';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[icon] + '</svg>';
    button.onclick = onClick;
    return button;
  }

  function div(id) {
    var node = document.createElement('div');
    node.id = id;
    return node;
  }

  /** Builds the stick and reports its position as x, y in -1..1 (y is up). */
  function buildStick(root, onMove) {
    var stick = div('tc-stick');
    // Dragging the picture, the room list and the keys below do the same job for assistive tech.
    stick.setAttribute('aria-hidden', 'true');
    var knob = div('tc-knob');
    stick.appendChild(knob);
    root.appendChild(stick);
    var pointer = null;

    function place(event) {
      var box = stick.getBoundingClientRect();
      var reach = box.width / 2 - knob.offsetWidth / 2 + 8;
      var dx = event.clientX - (box.left + box.width / 2);
      var dy = event.clientY - (box.top + box.height / 2);
      var scale = Math.min(1, reach / (Math.hypot(dx, dy) || 1));
      knob.style.transform = 'translate(' + dx * scale + 'px,' + dy * scale + 'px)';
      onMove(dx * scale / reach, -dy * scale / reach);
    }
    function release(event) {
      if (event.pointerId !== pointer) return;
      pointer = null;
      stick.classList.remove('held');
      knob.style.transform = '';
      onMove(0, 0);
    }
    stick.addEventListener('pointerdown', function (event) {
      if (pointer !== null) return;
      event.preventDefault();
      pointer = event.pointerId;
      stick.setPointerCapture(pointer);
      stick.classList.add('held');
      place(event);
    });
    stick.addEventListener('pointermove', function (event) { if (event.pointerId === pointer) place(event); });
    stick.addEventListener('pointerup', release);
    stick.addEventListener('pointercancel', release);
    stick.addEventListener('lostpointercapture', release);
  }

  /** W A S D, ignored while typing. Calls back with the summed direction. */
  function listenForKeys(onMove) {
    var held = {};
    function report() {
      var sum = Object.keys(held).reduce(function (at, key) {
        return [at[0] + KEYS[key][0], at[1] + KEYS[key][1]];
      }, [0, 0]);
      onMove(sum[0], sum[1]);
    }
    document.addEventListener('keydown', function (event) {
      var key = String(event.key).toLowerCase();
      if (!KEYS[key] || event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^(input|textarea|select)$/i.test(event.target.tagName || '')) return;
      held[key] = true;
      report();
    });
    document.addEventListener('keyup', function (event) {
      var key = String(event.key).toLowerCase();
      if (!held[key]) return;
      delete held[key];
      report();
    });
    window.addEventListener('blur', function () { held = {}; onMove(0, 0); });
  }

  function buildTools(tour, toggleHelp) {
    var bar = div('tc-tools');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Tour tools');
    var PSV = window.PhotoSphereViewer || {};
    function plugin(kind) {
      var viewer = tour.viewer();
      return viewer && PSV[kind] ? viewer.getPlugin(PSV[kind]) : null;
    }
    function run(kind, button) {
      var target = plugin(kind);
      if (!target) return;
      Promise.resolve(target.toggle()).then(function () {
        button.classList.toggle('on', !!(target.isEnabled && target.isEnabled()));
      }).catch(function () { tour.notice('This device does not offer that view.'); });
    }
    if (tour.stereo && window.matchMedia('(pointer: coarse)').matches) {
      var motion = toolButton('motion', 'Look around by moving your phone', function () { run('GyroscopePlugin', motion); });
      bar.appendChild(motion);
    }
    if (tour.stereo) {
      var vr = toolButton('vr', 'View in a VR headset', function () { run('StereoPlugin', vr); });
      bar.appendChild(vr);
    }
    bar.appendChild(toolButton('help', 'How to move around', toggleHelp));
    if (tour.root.requestFullscreen) {
      var full = toolButton('full', 'Full screen', function () {
        if (document.fullscreenElement) document.exitFullscreen();
        else tour.root.requestFullscreen().catch(function () { tour.notice('Full screen is not available here.'); });
      });
      full.id = 'tc-full';
      bar.appendChild(full);
    }
    tour.root.appendChild(bar);
  }

  function buildHelp(root) {
    var help = div('tc-help');
    help.setAttribute('role', 'status');
    help.hidden = true;
    var touch = window.matchMedia('(pointer: coarse)').matches;
    help.textContent = touch
      ? 'Drag the picture to look around. Push the stick up to move closer, and keep pushing to walk into the next room.'
      : 'Drag to look around. W and S move, A and D turn. Keep W pressed to walk into the next room.';
    root.appendChild(help);
    var timer = 0;
    return function show(ms) {
      clearTimeout(timer);
      help.hidden = !ms;
      if (ms) timer = setTimeout(function () { help.hidden = true; }, ms);
    };
  }

  function mount(tour) {
    var stick = [0, 0];
    var keys = [0, 0];
    var frame = 0;
    var last = 0;
    var pushed = 0;
    var waitUntil = 0;
    var hint = div('tc-hint');
    hint.setAttribute('aria-hidden', 'true');
    var showHelp = buildHelp(tour.root);
    tour.root.appendChild(hint);

    function direction() {
      return [shapeAxis(Math.max(-1, Math.min(1, stick[0] + keys[0]))), shapeAxis(Math.max(-1, Math.min(1, stick[1] + keys[1])))];
    }
    function setHint(text) {
      hint.textContent = text || hint.textContent;
      hint.classList.toggle('on', !!text);
      hint.style.setProperty('--push', Math.min(1, pushed / PUSH_SECONDS));
    }
    function wake() {
      if (frame || !(stick[0] || stick[1] || keys[0] || keys[1])) return;
      showHelp(0);
      tour.takeControl();
      last = performance.now();
      frame = requestAnimationFrame(step);
    }

    /** Where pushing on leads: { name, go }, or null when there is nowhere to go. */
    function destination(forward, yaw) {
      if (!forward) return tour.neighbour(-1);
      var door = doorAhead(tour.doors(), yaw);
      return door ? tour.throughDoor(door.link) : tour.neighbour(1);
    }
    function push(move, zoom, yaw, dt) {
      var forward = move > 0;
      var atLimit = forward ? zoom >= CLOSE_ENOUGH : zoom <= 1;
      var target = Math.abs(move) > 0.35 && atLimit ? destination(forward, yaw) : null;
      pushed = target ? pushed + dt : 0;
      setHint(target ? (forward ? 'Keep going: ' : 'Back to ') + target.name : '');
      if (!target || pushed < PUSH_SECONDS) return;
      pushed = 0;
      setHint('');
      waitUntil = performance.now() + SETTLE_MS;
      target.go();
    }
    function step(now) {
      frame = 0;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      var to = direction();
      var viewer = tour.viewer();
      if (!viewer || !(to[0] || to[1])) { pushed = 0; setHint(''); if (stick[0] || stick[1]) frame = requestAnimationFrame(step); return; }
      if (now > waitUntil) {
        var at = viewer.getPosition();
        var zoom = viewer.getZoomLevel();
        if (to[0]) viewer.rotate({ yaw: at.yaw + to[0] * TURN_SPEED * dt, pitch: at.pitch });
        if (to[1]) viewer.zoom(Math.max(0, Math.min(CLOSE_ENOUGH + 5, zoom + to[1] * MOVE_SPEED * dt)));
        push(to[1], zoom, at.yaw, dt);
      }
      frame = requestAnimationFrame(step);
    }

    buildStick(tour.root, function (x, y) { stick = [x, y]; wake(); });
    listenForKeys(function (x, y) { keys = [x, y]; wake(); });
    var helpOpen = tour.root.querySelector('#tc-help');
    buildTools(tour, function () { showHelp(helpOpen.hidden ? 7000 : 0); });
    document.body.classList.add('has-controls');
  }

  window.RealEVRTourControls = { mount: mount, doorAhead: doorAhead, shapeAxis: shapeAxis };
})();
