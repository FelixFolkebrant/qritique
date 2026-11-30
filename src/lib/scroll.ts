import { elementAt } from './elements';

export function scrollPageAt(event: WheelEvent, host: HTMLElement): boolean {
  const target = elementAt({ x: event.clientX, y: event.clientY }, host);
  const lineHeight = target ? Number.parseFloat(getComputedStyle(target).lineHeight) || 16 : 16;
  const scale = event.deltaMode === 1 ? lineHeight : 1;
  let x = event.deltaX * (event.deltaMode === 2 ? innerWidth : scale);
  let y = event.deltaY * (event.deltaMode === 2 ? innerHeight : scale);
  if (event.shiftKey && !x) {
    x = y;
    y = 0;
  }
  let handled = false;
  for (
    let element = target;
    element && element !== document.scrollingElement;
    element = element.parentElement
  ) {
    const style = getComputedStyle(element);
    const scrollX =
      /^(auto|scroll)$/.test(style.overflowX) && element.scrollWidth > element.clientWidth;
    const scrollY =
      /^(auto|scroll)$/.test(style.overflowY) && element.scrollHeight > element.clientHeight;
    const beforeX = element.scrollLeft;
    const beforeY = element.scrollTop;
    element.scrollBy({ left: scrollX ? x : 0, top: scrollY ? y : 0, behavior: 'instant' });
    const movedX = element.scrollLeft - beforeX;
    const movedY = element.scrollTop - beforeY;
    handled ||= movedX !== 0 || movedY !== 0;
    x -= movedX;
    y -= movedY;
    if (scrollX && style.overscrollBehaviorX !== 'auto' && x) {
      x = 0;
      handled = true;
    }
    if (scrollY && style.overscrollBehaviorY !== 'auto' && y) {
      y = 0;
      handled = true;
    }
    if (!x && !y) break;
  }
  if (handled && (x || y)) {
    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    const overflowX = root.overflowX === 'visible' ? body.overflowX : root.overflowX;
    const overflowY = root.overflowY === 'visible' ? body.overflowY : root.overflowY;
    window.scrollBy({
      left: /^(hidden|clip)$/.test(overflowX) ? 0 : x,
      top: /^(hidden|clip)$/.test(overflowY) ? 0 : y,
      behavior: 'instant',
    });
  }
  return handled;
}
