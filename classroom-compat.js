/* Classroom compatibility. No game rules or racer animation timing here. */
(function () {
  'use strict';
  // replaceChildren arrived much later than JavaScript modules.
  if (window.Element && !Element.prototype.replaceChildren) {
    Element.prototype.replaceChildren = function () {
      while (this.firstChild) this.removeChild(this.firstChild);
      for (var i = 0; i < arguments.length; i++) {
        var node = arguments[i];
        this.appendChild(typeof node === 'string' ? document.createTextNode(node) : node);
      }
    };
  }
  if (window.NodeList && !NodeList.prototype.forEach) NodeList.prototype.forEach = Array.prototype.forEach;
  var screen = document.getElementById('race-screen');
  var frame = document.getElementById('race-fit-frame');
  if (!screen || !frame) return;
  var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
  var scheduled = false;
  var supports = function (property, value) {
    return !!(window.CSS && CSS.supports && CSS.supports(property, value));
  };
  var oldPosition = !supports('left', 'min(1px, 2px)');
  // Keep the same endpoint formula on browsers without CSS min().
  function positionFallback() {
    if (!oldPosition || screen.classList.contains('hidden')) return;
    var lanes = screen.querySelectorAll('.lane-road');
    for (var i = 0; i < lanes.length; i++) {
      var road = lanes[i], racer = road.querySelector('.race-monster'), fill = road.querySelector('.progress-fill');
      if (!racer || !fill || !road.clientWidth) continue;
      var percentage = parseFloat(fill.style.width) || 0;
      racer.style.left = Math.min(road.clientWidth * percentage / 100 - 1, road.clientWidth - racer.offsetWidth) + 'px';
    }
  }
  function fit() {
    scheduled = false;
    if (screen.classList.contains('hidden')) return;
    var desktop = screen.clientWidth >= 701 && screen.clientHeight >= 360;
    screen.classList.toggle('fit-desktop', desktop);
    if (!desktop) {
      frame.style.cssText = '';
      screen.removeAttribute('data-fit-scale');
      positionFallback();
      return;
    }
    // Layout at a readable logical size, scale only when required, never crop.
    var computed = window.getComputedStyle(screen);
    var left = parseFloat(computed.paddingLeft) || 0;
    var right = parseFloat(computed.paddingRight) || 0;
    var top = parseFloat(computed.paddingTop) || 0;
    var bottom = parseFloat(computed.paddingBottom) || 0;
    var availableW = Math.max(1, screen.clientWidth - left - right);
    var availableH = Math.max(1, screen.clientHeight - top - bottom);
    var logicalW = Math.max(960, availableW);
    frame.style.width = logicalW + 'px';
    frame.style.minHeight = availableH + 'px';
    frame.style.height = 'auto';
    frame.style.transform = 'none';
    var naturalH = Math.max(frame.offsetHeight, frame.scrollHeight);
    var naturalW = Math.max(logicalW, frame.scrollWidth);
    var scale = Math.min(1, availableW / naturalW, availableH / Math.max(1, naturalH));
    // The absolute wrapper has no effect on document scroll dimensions.
    frame.style.left = (left + (availableW - logicalW * scale) / 2) + 'px';
    frame.style.top = (top + (availableH - naturalH * scale) / 2) + 'px';
    frame.style.transform = 'scale(' + scale + ')';
    screen.setAttribute('data-fit-scale', String(scale));
    positionFallback();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    raf(fit);
  }
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  document.addEventListener('fullscreenchange', schedule);
  document.addEventListener('webkitfullscreenchange', schedule);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', schedule);
  if (window.MutationObserver) {
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type !== 'attributes' || r.attributeName === 'class' ||
            (oldPosition && r.target.classList && r.target.classList.contains('progress-fill'))) {
          schedule(); return;
        }
      }
    }).observe(screen, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['class','style']});
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  // Warm the four original sprites before the first race; keep references alive.
  var images = ['pikachu','charmander','bulbasaur','squirtle'].map(function (name) {
    var image = new Image();
    image.onload = schedule;
    image.src = 'assets/pokemon-' + name + '.svg';
    return image;
  });
  window.addEventListener('load', function () { schedule(); images.forEach(function (image) { if (image.complete) schedule(); }); });
  schedule();
}());
