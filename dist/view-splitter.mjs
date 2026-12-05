export function mountViewSplitter(container, stage, rail) {
  const handle = container.ownerDocument.createElement('div');
  handle.className = 'view-splitter';
  handle.tabIndex = 0;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', 'Resize view and controls');
  if (rail.id) handle.setAttribute('aria-controls', rail.id);
  rail.before(handle);

  function measure() {
    const scene = stage.getBoundingClientRect();
    const panel = rail.getBoundingClientRect();
    const style = getComputedStyle(container);
    const pixels = value => Number.parseFloat(value) || 0;
    const room = container.clientWidth - pixels(style.paddingLeft) - pixels(style.paddingRight)
      - 2 * pixels(style.columnGap) - handle.getBoundingClientRect().width;
    const available = Math.max(0, Math.round(Math.min(scene.width + panel.width, room)));
    const compact = available < 560;
    const minimum = Math.round(Math.min(available * .48, compact ? 145 : 230));
    const maximum = available - Math.round(Math.min(available * .52, compact ? 145 : 320));
    return { minimum, maximum, current: Math.round(panel.width) };
  }

  function reflect() {
    const values = measure();
    handle.setAttribute('aria-valuemin', String(values.minimum));
    handle.setAttribute('aria-valuemax', String(values.maximum));
    handle.setAttribute('aria-valuenow', String(values.current));
    handle.setAttribute('aria-valuetext', `${values.current} pixels for controls`);
  }

  function setWidth(requested) {
    const { minimum, maximum } = measure();
    const width = Math.round(Math.max(minimum, Math.min(maximum, requested)));
    container.style.setProperty('--view-rail-width', `${width}px`);
    reflect();
  }

  let drag;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    drag = { id: event.pointerId, x: event.clientX, width: measure().current };
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) setWidth(drag.width + drag.x - event.clientX);
  });
  handle.addEventListener('lostpointercapture', () => { drag = undefined; });
  handle.addEventListener('keydown', event => {
    const { minimum, maximum, current } = measure();
    const step = event.shiftKey ? 32 : 12;
    const next = { ArrowLeft: current + step, ArrowRight: current - step, Home: minimum, End: maximum }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setWidth(next);
  });
  handle.addEventListener('dblclick', () => {
    container.style.removeProperty('--view-rail-width');
    reflect();
  });

  new ResizeObserver(() => {
    if (container.style.getPropertyValue('--view-rail-width')) setWidth(measure().current);
    else reflect();
  }).observe(container);
  reflect();
  return handle;
}
