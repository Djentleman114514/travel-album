// Page offsets start at zero. The front and back covers stand alone.
export function spreadStart(offset) {
  return offset > 0 && offset % 2 === 0 ? offset - 1 : offset;
}

export function spreadPages(offset, pageCount) {
  const start = spreadStart(offset);
  return start === 0 || start === pageCount - 1 ? [start] : [start, start + 1];
}

// The progress bar advances one full spread per step.
export function spreadOffset(step) {
  return Math.max(0, 2 * step - 1);
}
