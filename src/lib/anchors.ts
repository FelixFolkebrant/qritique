import { elementAt, elementBounds, resolveElement, selectorFor } from './elements';
import { translateAnnotation } from './geometry';
import type { Annotation, AnnotationSnapshot, Bounds, Point } from './types';

export function contentOrigin(element: HTMLElement): Point {
  const bounds = elementBounds(element);
  return { x: bounds.x - element.scrollLeft, y: bounds.y - element.scrollTop };
}

export function anchorAt(point: Point, host: HTMLElement): Annotation['anchor'] {
  let element = elementAt({ x: point.x - scrollX, y: point.y - scrollY }, host);
  for (; element && element !== document.scrollingElement; element = element.parentElement) {
    const style = getComputedStyle(element);
    if (
      (/^(auto|scroll)$/.test(style.overflowX) && element.scrollWidth > element.clientWidth) ||
      (/^(auto|scroll)$/.test(style.overflowY) && element.scrollHeight > element.clientHeight)
    )
      return { selector: selectorFor(element), origin: contentOrigin(element) };
  }
}

export function annotationPoint(annotation: Annotation, point: Point): Point {
  const element = annotation.anchor && resolveElement(annotation.anchor.selector);
  if (!element || !annotation.anchor) return point;
  const origin = contentOrigin(element);
  return {
    x: point.x - origin.x + annotation.anchor.origin.x,
    y: point.y - origin.y + annotation.anchor.origin.y,
  };
}

export function containerClip(container: HTMLElement): Bounds {
  let left = 0;
  let top = 0;
  let right = Math.max(document.documentElement.scrollWidth, innerWidth);
  let bottom = Math.max(document.documentElement.scrollHeight, innerHeight);
  for (
    let element: HTMLElement | null = container;
    element && element !== document.scrollingElement;
    element = element.parentElement
  ) {
    const bounds = elementBounds(element);
    const style = getComputedStyle(element);
    if (style.overflowX !== 'visible') {
      left = Math.max(left, bounds.x + element.clientLeft);
      right = Math.min(right, bounds.x + element.clientLeft + element.clientWidth);
    }
    if (style.overflowY !== 'visible') {
      top = Math.max(top, bounds.y + element.clientTop);
      bottom = Math.min(bottom, bounds.y + element.clientTop + element.clientHeight);
    }
  }
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

export function resolveAnnotation(annotation: Annotation): AnnotationSnapshot {
  if (annotation.element) {
    const element = resolveElement(annotation.element.selector);
    return element ? { ...annotation, bounds: elementBounds(element) } : annotation;
  }
  const container = annotation.anchor && resolveElement(annotation.anchor.selector);
  if (!container || !annotation.anchor) return annotation;
  const origin = contentOrigin(container);
  return {
    ...translateAnnotation(annotation, {
      x: origin.x - annotation.anchor.origin.x,
      y: origin.y - annotation.anchor.origin.y,
    }),
    anchor: { ...annotation.anchor, origin },
    clip: containerClip(container),
  };
}
