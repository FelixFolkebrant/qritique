import { containerClip, contentOrigin, resolveAnnotation } from './anchors';
import type { Bridge } from './bridge';
import { elementBounds, resolveElement } from './elements';
import { translateAnnotation } from './geometry';
import { MAX_IMAGE_PIXELS } from './messages';
import type { Annotation, AnnotationSnapshot, Bounds, Point } from './types';

export function captureBounds(
  annotations: AnnotationSnapshot[],
  page: { width: number; height: number },
): Bounds {
  if (!annotations.length)
    throw new Error('Mark an area in the selected groups before exporting an image.');
  const bounds = annotations.flatMap((annotation) => {
    const { bounds, delta } = annotation;
    if (annotation.clip) {
      const visible = intersection(bounds, annotation.clip);
      if (!visible)
        throw new Error('Scroll the marked panel content into view before exporting an image.');
      return [visible];
    }
    return annotation.tool === 'move' && delta
      ? [bounds, { ...bounds, x: bounds.x - delta.x, y: bounds.y - delta.y }]
      : [bounds];
  });
  const x = Math.max(0, Math.floor(Math.min(...bounds.map((b) => b.x)) - 48));
  const y = Math.max(0, Math.floor(Math.min(...bounds.map((b) => b.y)) - 48));
  const right = Math.min(page.width, Math.ceil(Math.max(...bounds.map((b) => b.x + b.width)) + 48));
  const bottom = Math.min(
    page.height,
    Math.ceil(Math.max(...bounds.map((b) => b.y + b.height)) + 48),
  );
  if (right <= x || bottom <= y) throw new Error('The selected marks are outside the page.');
  return { x, y, width: right - x, height: bottom - y };
}

function intersection(a: Bounds, b: Bounds): Bounds | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

function union(a: Bounds, b: Bounds): Bounds {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

function subtract(area: Bounds, covered: Bounds): Bounds[] {
  const overlap = intersection(area, covered);
  if (!overlap) return [area];
  return [
    { ...area, height: overlap.y - area.y },
    {
      ...area,
      y: overlap.y + overlap.height,
      height: area.y + area.height - overlap.y - overlap.height,
    },
    { x: area.x, y: overlap.y, width: overlap.x - area.x, height: overlap.height },
    {
      x: overlap.x + overlap.width,
      y: overlap.y,
      width: area.x + area.width - overlap.x - overlap.width,
      height: overlap.height,
    },
  ].filter((bounds) => bounds.width > 0 && bounds.height > 0);
}

const readingOrder = (a: Bounds, b: Bounds) => a.y - b.y || a.x - b.x;

export function captureRegions(
  annotations: Annotation[],
  page: { width: number; height: number },
): Bounds[] {
  if (!annotations.length)
    throw new Error('Mark an area in the selected groups before exporting an image.');
  const regions: Bounds[] = [];
  for (const annotation of annotations) {
    let region = captureBounds([annotation], page);
    for (let i = 0; i < regions.length; ) {
      if (intersection(region, regions[i]!)) {
        region = union(region, regions.splice(i, 1)[0]!);
        i = 0;
      } else i++;
    }
    regions.push(region);
  }
  return regions.sort(readingOrder);
}

export function captureTiles(
  regions: Bounds[],
  page: { width: number; height: number },
  viewport: Bounds,
): Bounds[] {
  let remaining = [...regions];
  const tiles: Bounds[] = [];
  while (remaining.length) {
    remaining.sort(readingOrder);
    const first = remaining[0]!;
    let area = {
      ...first,
      width: Math.min(first.width, viewport.width),
      height: Math.min(first.height, viewport.height),
    };
    for (const bounds of remaining) {
      const combined = union(area, bounds);
      if (combined.width <= viewport.width && combined.height <= viewport.height) area = combined;
    }
    const fitsCurrent =
      area.x >= viewport.x &&
      area.y >= viewport.y &&
      area.x + area.width <= viewport.x + viewport.width &&
      area.y + area.height <= viewport.y + viewport.height;
    const tile = {
      ...viewport,
      x: fitsCurrent ? viewport.x : Math.min(area.x, Math.max(0, page.width - viewport.width)),
      y: fitsCurrent ? viewport.y : Math.min(area.y, Math.max(0, page.height - viewport.height)),
    };
    tiles.push(tile);
    if (tiles.length > 80)
      throw new Error('The selected areas are too large to capture in one image.');
    remaining = remaining.flatMap((bounds) => subtract(bounds, tile));
  }
  return tiles.sort((a, b) => {
    const aCurrent = a.x === viewport.x && a.y === viewport.y;
    const bCurrent = b.x === viewport.x && b.y === viewport.y;
    return Number(bCurrent) - Number(aCurrent) || readingOrder(a, b);
  });
}

const settle = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );

type CaptureSurface = {
  element: HTMLElement | null;
  page: { width: number; height: number };
  annotations: AnnotationSnapshot[];
};

function panelFor(annotation: Annotation): HTMLElement | null {
  if (annotation.anchor) return resolveElement(annotation.anchor.selector);
  let element = annotation.element && resolveElement(annotation.element.selector)?.parentElement;
  for (; element && element !== document.scrollingElement; element = element.parentElement) {
    const style = getComputedStyle(element);
    if (
      (/^(auto|scroll)$/.test(style.overflowX) && element.scrollWidth > element.clientWidth) ||
      (/^(auto|scroll)$/.test(style.overflowY) && element.scrollHeight > element.clientHeight)
    )
      return element;
  }
  return null;
}

function offsetBounds(bounds: Bounds, offset: Point): Bounds {
  return { ...bounds, x: bounds.x + offset.x, y: bounds.y + offset.y };
}

function panelOrigin(element: HTMLElement): Point {
  const origin = contentOrigin(element);
  return { x: origin.x + element.clientLeft, y: origin.y + element.clientTop };
}

function panelViewport(element: HTMLElement): Bounds | null {
  const clip = intersection(containerClip(element), {
    x: scrollX,
    y: scrollY,
    width: innerWidth,
    height: innerHeight,
  });
  const origin = panelOrigin(element);
  return clip && offsetBounds(clip, { x: -origin.x, y: -origin.y });
}

function revealPanelArea(panel: HTMLElement, area: Bounds) {
  for (
    let element: HTMLElement | null = panel;
    element && element !== document.scrollingElement;
    element = element.parentElement
  ) {
    const bounds = elementBounds(element);
    const target = offsetBounds(area, panelOrigin(panel));
    const x = bounds.x + element.clientLeft;
    const y = bounds.y + element.clientTop;
    const style = getComputedStyle(element);
    element.scrollBy({
      left:
        /^(auto|scroll|hidden)$/.test(style.overflowX) &&
        (target.x < x || target.x + target.width > x + element.clientWidth)
          ? target.x - x
          : 0,
      top:
        /^(auto|scroll|hidden)$/.test(style.overflowY) &&
        (target.y < y || target.y + target.height > y + element.clientHeight)
          ? target.y - y
          : 0,
      behavior: 'instant',
    });
  }
  const target = offsetBounds(area, panelOrigin(panel));
  window.scrollBy({
    left:
      target.x < scrollX || target.x + target.width > scrollX + innerWidth ? target.x - scrollX : 0,
    top:
      target.y < scrollY || target.y + target.height > scrollY + innerHeight
        ? target.y - scrollY
        : 0,
    behavior: 'instant',
  });
}

export async function capturePage(bridge: Bridge, annotations: Annotation[], host: HTMLElement) {
  if (!annotations.length)
    throw new Error('Mark an area in the selected groups before exporting an image.');
  const original = { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight };
  const page = {
    width: Math.max(document.documentElement.scrollWidth, innerWidth),
    height: Math.max(document.documentElement.scrollHeight, innerHeight),
  };
  const surfaces: CaptureSurface[] = [];
  for (const annotation of annotations) {
    const element = panelFor(annotation);
    let surface = surfaces.find((item) => item.element === element);
    if (!surface) {
      surface = {
        element,
        page: element
          ? {
              width: element.scrollWidth,
              height: element.scrollHeight,
            }
          : page,
        annotations: [],
      };
      surfaces.push(surface);
    }
    const resolved = resolveAnnotation(annotation);
    const origin = element ? panelOrigin(element) : { x: 0, y: 0 };
    surface.annotations.push({
      ...translateAnnotation(resolved, { x: -origin.x, y: -origin.y }),
      clip: undefined,
    });
  }
  const sections = surfaces.flatMap((surface) =>
    captureRegions(surface.annotations, surface.page).map((bounds) => ({
      surface,
      bounds,
      y: 0,
      remaining: [bounds],
    })),
  );
  const readingBounds = (section: (typeof sections)[number]) =>
    section.surface.element
      ? offsetBounds(section.bounds, elementBounds(section.surface.element))
      : section.bounds;
  sections.sort((a, b) => readingOrder(readingBounds(a), readingBounds(b)));
  let outputY = 0;
  for (const section of sections) {
    section.y = outputY;
    outputY += section.bounds.height + 24;
  }
  const viewport = {
    x: 0,
    y: 0,
    width: Math.max(...sections.map(({ bounds }) => bounds.width)),
    height: outputY - 24,
  };
  const scale = Math.min(
    devicePixelRatio,
    16384 / viewport.width,
    32760 / viewport.height,
    Math.sqrt(MAX_IMAGE_PIXELS / (viewport.width * viewport.height)),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width * scale));
  canvas.height = Math.max(1, Math.floor(viewport.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create the image.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const floating: {
    element: HTMLElement;
    surfaces: CaptureSurface[];
    visibility: string;
    priority: string;
  }[] = [];
  const scrollers = new Map<
    HTMLElement,
    { x: number; y: number; snap: string; priority: string }
  >();
  for (const surface of surfaces) {
    for (let element = surface.element; element; element = element.parentElement) {
      if (!scrollers.has(element))
        scrollers.set(element, {
          x: element.scrollLeft,
          y: element.scrollTop,
          snap: element.style.getPropertyValue('scroll-snap-type'),
          priority: element.style.getPropertyPriority('scroll-snap-type'),
        });
    }
  }
  let captureCount = 0;
  try {
    for (const element of scrollers.keys())
      element.style.setProperty('scroll-snap-type', 'none', 'important');
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (element === host || host.contains(element)) continue;
      const position = getComputedStyle(element).position;
      if (position !== 'fixed' && position !== 'sticky') continue;
      const bounds = elementBounds(element);
      floating.push({
        element,
        surfaces: surfaces.filter((surface) => {
          if (surface.element)
            return element === surface.element || element.contains(surface.element);
          return surface.annotations.some((a) => {
            const selected = a.element && resolveElement(a.element.selector);
            return selected
              ? element === selected || element.contains(selected)
              : a.bounds.width <= bounds.width &&
                  a.bounds.height <= bounds.height &&
                  Boolean(intersection(a.bounds, bounds));
          });
        }),
        visibility: element.style.getPropertyValue('visibility'),
        priority: element.style.getPropertyPriority('visibility'),
      });
    }
    for (const surface of surfaces) {
      const currentSections = sections.filter((section) => section.surface === surface);
      const tiles = surface.element
        ? []
        : captureTiles(
            currentSections.map(({ bounds }) => bounds),
            page,
            original,
          );
      if (
        !surface.element &&
        floating.some((item) => item.surfaces.includes(surface)) &&
        !tiles.some((tile) => tile.x === original.x && tile.y === original.y)
      )
        tiles.unshift(original);
      while (currentSections.some((section) => section.remaining.length)) {
        if (++captureCount > 80)
          throw new Error('The selected areas are too large to capture in one image.');
        if (surface.element) {
          const area = currentSections
            .flatMap((section) => section.remaining)
            .sort(readingOrder)[0]!;
          revealPanelArea(surface.element, area);
        } else {
          const tile = tiles.shift();
          if (!tile) throw new Error('Unable to capture all selected marks.');
          if (
            !currentSections.some((section) =>
              section.remaining.some((area) => intersection(area, tile)),
            )
          )
            continue;
          window.scrollTo({ left: tile.x, top: tile.y, behavior: 'instant' });
        }
        for (const item of floating) {
          if (
            item.surfaces.includes(surface) &&
            (surface.element || (scrollX === original.x && scrollY === original.y))
          )
            item.element.style.setProperty('visibility', item.visibility, item.priority);
          else item.element.style.setProperty('visibility', 'hidden', 'important');
        }
        await settle();
        await new Promise((resolve) => setTimeout(resolve, 100));
        const tile = surface.element
          ? panelViewport(surface.element)
          : { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight };
        if (
          !tile ||
          !currentSections.some((section) =>
            section.remaining.some((area) => intersection(area, tile)),
          )
        )
          throw new Error('Unable to reveal the marked content. The panel may have changed.');
        const origin = surface.element ? panelOrigin(surface.element) : { x: 0, y: 0 };
        const screen = { x: scrollX, y: scrollY };
        const image = new Image();
        image.src = await bridge.capture();
        await image.decode();
        const currentOrigin = surface.element ? panelOrigin(surface.element) : origin;
        const currentTile = surface.element ? panelViewport(surface.element) : tile;
        if (
          scrollX !== screen.x ||
          scrollY !== screen.y ||
          innerWidth !== original.width ||
          innerHeight !== original.height ||
          Math.max(document.documentElement.scrollWidth, innerWidth) !== page.width ||
          Math.max(document.documentElement.scrollHeight, innerHeight) !== page.height ||
          currentOrigin.x !== origin.x ||
          currentOrigin.y !== origin.y ||
          !currentTile ||
          Object.keys(tile).some(
            (key) => tile[key as keyof Bounds] !== currentTile[key as keyof Bounds],
          ) ||
          (surface.element &&
            (!surface.element.isConnected ||
              surface.element.scrollWidth !== surface.page.width ||
              surface.element.scrollHeight !== surface.page.height))
        )
          throw new Error('The page changed while capturing. Please try again.');
        for (const section of currentSections) {
          for (const area of section.remaining) {
            const clip = intersection(area, tile);
            if (!clip) continue;
            ctx.drawImage(
              image,
              ((clip.x + origin.x - screen.x) * image.naturalWidth) / innerWidth,
              ((clip.y + origin.y - screen.y) * image.naturalHeight) / innerHeight,
              (clip.width * image.naturalWidth) / innerWidth,
              (clip.height * image.naturalHeight) / innerHeight,
              (clip.x - section.bounds.x) * scale,
              (clip.y - section.bounds.y + section.y) * scale,
              clip.width * scale,
              clip.height * scale,
            );
          }
          section.remaining = section.remaining.flatMap((area) => subtract(area, tile));
        }
      }
    }
    return {
      dataUrl: canvas.toDataURL('image/png'),
      viewport,
      annotations: surfaces.flatMap((surface) =>
        surface.annotations.map((annotation) => {
          const bounds = captureBounds([annotation], surface.page);
          const section = sections.find(
            (section) =>
              section.surface === surface &&
              bounds.x >= section.bounds.x &&
              bounds.y >= section.bounds.y &&
              bounds.x + bounds.width <= section.bounds.x + section.bounds.width &&
              bounds.y + bounds.height <= section.bounds.y + section.bounds.height,
          )!;
          const offset = { x: -section.bounds.x, y: section.y - section.bounds.y };
          return {
            ...translateAnnotation(annotation, offset),
            clip: surface.element ? offsetBounds(section.bounds, offset) : undefined,
          };
        }),
      ),
    };
  } finally {
    for (const item of floating)
      item.element.style.setProperty('visibility', item.visibility, item.priority);
    for (const [element, position] of scrollers)
      element.scrollTo({ left: position.x, top: position.y, behavior: 'instant' });
    window.scrollTo({ left: original.x, top: original.y, behavior: 'instant' });
    await settle();
    for (const [element, position] of scrollers)
      element.style.setProperty('scroll-snap-type', position.snap, position.priority);
  }
}
