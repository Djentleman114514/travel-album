// Keep a pinch and the one-finger pan that follows it in the same gesture.
export function gestures(canvas, actions, signal) {
  const points = new Map();
  let scale = 1, x = 0, y = 0;
  let start, pinch, timer, tap;
  const clamp = (v, max) => Math.max(-max, Math.min(max, v));
  const inactive = () => Boolean(signal?.aborted) || !canvas.isConnected;
  const pair = () => {
    const [a, b] = points.values();
    return {
      x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  };
  function move(zoom, left, top) {
    if (inactive()) return;
    const image = canvas.lastElementChild?.querySelector(".full");
    if (!image) return;
    scale = Math.min(5, Math.max(1, zoom));
    x = clamp(left, Math.max(0, (scale * image.offsetWidth - canvas.clientWidth) / 2));
    y = clamp(top, Math.max(0, (scale * image.offsetHeight - canvas.clientHeight) / 2));
    image.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
    canvas.classList.toggle("zoomed", scale > 1);
    if (scale > 1.25) actions.onZoom?.(scale);
  }
  function reset() {
    clearTimeout(timer);
    tap = null;
    points.clear();
    if (!inactive()) move(1, 0, 0);
    scale = 1;
    canvas.classList.remove("zoomed");
  }
  signal?.addEventListener("abort", () => {
    clearTimeout(timer);
    tap = null;
    points.clear();
  });
  addEventListener("resize", reset, signal ? { signal } : undefined);

  canvas.onpointerdown = event => {
    if (inactive() || event.button || event.target.closest("a,button") || points.size >= 2) return;
    actions.wake();
    canvas.setPointerCapture(event.pointerId);
    points.set(event.pointerId, event);
    if (points.size === 1) {
      start = { x, y, point: event, panning: scale > 1, pinched: false };
    } else {
      clearTimeout(timer);
      tap = null;
      pinch = { ...pair(), scale, left: x, top: y };
      start.pinched = true;
    }
  };
  canvas.onpointermove = event => {
    if (inactive() || !points.has(event.pointerId)) return;
    points.set(event.pointerId, event);
    if (points.size === 2) {
      const p = pair();
      const zoom = Math.max(1, Math.min(5, pinch.scale * p.distance / Math.max(1, pinch.distance)));
      const r = zoom / pinch.scale;
      const rect = canvas.getBoundingClientRect();
      const dx = pinch.x - rect.left - rect.width / 2;
      const dy = pinch.y - rect.top - rect.height / 2;
      move(zoom, pinch.left * r + p.x - pinch.x + dx * (1 - r), pinch.top * r + p.y - pinch.y + dy * (1 - r));
    } else if (start.panning) {
      move(scale, start.x + event.clientX - start.point.clientX, start.y + event.clientY - start.point.clientY);
    }
  };
  canvas.onpointercancel = reset;
  canvas.onpointerup = event => {
    if (inactive() || !points.delete(event.pointerId)) return;
    if (points.size) {
      start = { x, y, point: points.values().next().value, panning: true, pinched: true };
      return;
    }
    if (start.pinched) return;
    const dx = event.clientX - start.point.clientX;
    const dy = event.clientY - start.point.clientY;
    if (Math.hypot(dx, dy) > 10) {
      clearTimeout(timer);
      tap = null;
      if (start.panning) return;
      if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy)) actions.step(dx < 0 ? 1 : -1);
      else if (dy > 85 && dy > Math.abs(dx)) actions.exit();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const at = (event.clientX - rect.left) / rect.width;
    const isTouch = event.pointerType !== "mouse";
    if (tap && Math.hypot(event.clientX - tap.clientX, event.clientY - tap.clientY) < 32) {
      clearTimeout(timer);
      tap = null;
      if (!isTouch) actions.immersive();
      else if (scale > 1) reset();
      else move(2.6, (.5 - at) * rect.width * 1.6, (rect.height / 2 + rect.top - event.clientY) * 1.6);
      return;
    }
    tap = event;
    timer = setTimeout(() => {
      tap = null;
      if (inactive() || scale > 1) return;
      if (isTouch || (at > 1 / 3 && at < 2 / 3)) actions.toggle();
      else actions.step(at < .5 ? -1 : 1);
    }, 260);
  };

  let total = 0, last = 0, fired = false;
  canvas.addEventListener("wheel", event => {
    if (inactive() || event.ctrlKey || scale > 1) return;
    event.preventDefault();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const now = performance.now();
    if (now - last > 150 || delta * total < 0) { total = 0; fired = false; }
    last = now;
    total += delta * (event.deltaMode ? 18 : 1);
    if (!fired && Math.abs(total) >= 40) {
      fired = true;
      actions.step(Math.sign(total));
    }
  }, { passive: false });
  return { reset, zoomed: () => scale > 1 };
}
