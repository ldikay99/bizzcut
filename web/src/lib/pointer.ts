/** setPointerCapture that never throws (synthetic or already released pointers). */
export function capturePointer(el: Element, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* no active pointer: the gesture still works without capture */
  }
}
