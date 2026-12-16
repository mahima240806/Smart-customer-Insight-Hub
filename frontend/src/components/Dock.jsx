'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import './Dock.css';

const SIDES = ['bottom', 'top', 'left', 'right'];
const EDGE = 12;
const HOP = 0.4;
const HOP_TIME = 0.38;
const HOLD_TIME = 450;
const TAIL = 9;
const TAIL_HALF = 9;
const MENU_RADIUS = 10;
const MENU_GAP = 8;
const MARGIN = 8;
const POP = 'cubic-bezier(0.2, 1.25, 0.4, 1)';

const THEMES = {
  light: {
    '--dock-panel': 'linear-gradient(160deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 250, 243, 0.56) 100%)',
    '--dock-panel-edge': 'rgba(255, 255, 255, 0.94)',
    '--dock-panel-highlight': '#FFFFFF',
    '--dock-panel-shadow': '0 22px 46px -18px rgba(120, 86, 44, 0.28), 0 8px 20px -8px rgba(120, 86, 44, 0.14)',
    '--dock-tile': 'linear-gradient(165deg, rgba(255, 255, 255, 0.96) 0%, rgba(252, 245, 236, 0.80) 100%)',
    '--dock-tile-edge': 'rgba(255, 255, 255, 0.95)',
    '--dock-tile-highlight': '#FFFFFF',
    '--dock-tile-shadow': '0 6px 14px -4px rgba(120, 86, 44, 0.16)',
    '--dock-ink': '#18181B',
    '--dock-active-bg': 'linear-gradient(135deg, #FF7E42, #F45818)',
    '--dock-active-edge': 'rgba(255, 160, 112, 0.88)',
    '--dock-active-ink': '#FFFFFF',
    '--dock-label': '#18181B',
    '--dock-label-ink': '#FFFFFF',
    '--dock-dot': '#FF6B2B',
    '--dock-separator': 'rgba(24, 24, 27, 0.12)',
    '--dock-press': 'brightness(0.92)',
    '--dock-menu': 'rgba(255, 252, 247, 0.92)',
    '--dock-menu-edge': 'rgba(255, 255, 255, 0.92)',
    '--dock-menu-ink': '#18181B',
    '--dock-menu-muted': 'rgba(24, 24, 27, 0.42)',
    '--dock-menu-separator': 'rgba(24, 24, 27, 0.09)',
    '--dock-menu-shadow': '0 18px 40px -12px rgba(120, 86, 44, 0.24), 0 4px 12px rgba(24, 24, 27, 0.08)'
  }
};

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const hasBadge = badge => badge !== undefined && badge !== null && badge !== false;
const usable = row => !!row && !row.separator && !row.disabled;
const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

const menuPath = (width, height, side, at) => {
  const r = MENU_RADIUS;
  const p = (x, y) => `${(x + TAIL).toFixed(2)} ${(y + TAIL).toFixed(2)}`;
  const tail = (x, y, dx, dy, nx, ny) => {
    const q = (u, v) => p(x + dx * u + nx * v, y + dy * u + ny * v);
    return `L ${q(-TAIL_HALF, 0)} L ${q(-TAIL_HALF * 0.18, TAIL * 0.82)} Q ${q(0, TAIL)} ${q(TAIL_HALF * 0.18, TAIL * 0.82)} L ${q(TAIL_HALF, 0)}`;
  };
  return [
    `M ${p(r, 0)}`,
    side === 'top' ? tail(at, 0, 1, 0, 0, -1) : '',
    `L ${p(width - r, 0)} A ${r} ${r} 0 0 1 ${p(width, r)}`,
    side === 'right' ? tail(width, at, 0, 1, 1, 0) : '',
    `L ${p(width, height - r)} A ${r} ${r} 0 0 1 ${p(width - r, height)}`,
    side === 'bottom' ? tail(at, height, -1, 0, 0, 1) : '',
    `L ${p(r, height)} A ${r} ${r} 0 0 1 ${p(0, height - r)}`,
    side === 'left' ? tail(0, at, 0, -1, -1, 0) : '',
    `L ${p(0, r)} A ${r} ${r} 0 0 1 ${p(r, 0)} Z`
  ].join(' ');
};

const CheckGlyph = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ChevronGlyph = () => (
  <svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M6 3.5L10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function DockMenu({
  rows,
  label,
  side = null,
  point,
  edge,
  tokens,
  nested = false,
  focusFirst = false,
  closing = false,
  pressingRef,
  onSelect,
  onDismiss,
  onBack,
  onEnter,
  onExited
}) {
  const outerRef = useRef(null);
  const listRef = useRef(null);
  const glassRef = useRef(null);
  const shapeRef = useRef(null);
  const pathRef = useRef(null);
  const highlightRef = useRef(null);
  const rowRefs = useRef([]);
  const frameRef = useRef(null);
  const timerRef = useRef(0);
  const aliveRef = useRef(true);
  const reduceRef = useRef(false);
  const callbacks = useRef({});
  const [active, setActive] = useState(-1);
  const [sub, setSub] = useState(null);
  const [blink, setBlink] = useState(false);
  const [chosen, setChosen] = useState(false);
  const checks = rows.some(row => row && !row.separator && row.checked !== undefined);

  callbacks.current = { onSelect, onDismiss, onBack, onExited };

  useIsomorphicLayoutEffect(() => {
    const outer = outerRef.current;
    const list = listRef.current;
    const glass = glassRef.current;
    const shape = pathRef.current;
    if (!outer || !list || !glass || !shape) return undefined;
    aliveRef.current = true;
    const layers = [outer.firstElementChild, glass, shapeRef.current, list].filter(Boolean);
    const { x, y } = point ?? { x: 0, y: 0 };
    const box = edge ?? { left: 0, right: 0, top: 0 };
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    reduceRef.current = reduce;
    const width = list.offsetWidth;
    const height = list.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    let left;
    let top;
    let at = 0;
    let origin;
    if (side === 'bottom' || side === 'top') {
      left = clamp(x - width / 2, MARGIN, vw - MARGIN - width);
      top = side === 'bottom' ? y - TAIL - height : y + TAIL;
      at = clamp(x - left, MENU_RADIUS + TAIL_HALF, width - MENU_RADIUS - TAIL_HALF);
      origin = `${at}px ${side === 'bottom' ? height + TAIL : -TAIL}px`;
    } else if (side === 'left' || side === 'right') {
      top = clamp(y - height / 2, MARGIN, vh - MARGIN - height);
      left = side === 'right' ? x - TAIL - width : x + TAIL;
      at = clamp(y - top, MENU_RADIUS + TAIL_HALF, height - MENU_RADIUS - TAIL_HALF);
      origin = `${side === 'right' ? width + TAIL : -TAIL}px ${at}px`;
    } else {
      const flip = box.right - 4 + width > vw - MARGIN && box.left + 4 - width >= MARGIN;
      left = flip ? box.left + 4 - width : box.right - 4;
      top = clamp(box.top - 5, MARGIN, vh - MARGIN - height);
      origin = flip ? 'right top' : 'left top';
    }
    const path = menuPath(width, height, side, at);
    frameRef.current = { left, top, width, height };
    outer.style.left = `${left}px`;
    outer.style.top = `${top}px`;
    outer.style.transformOrigin = origin;
    outer.style.visibility = 'visible';
    glass.style.clipPath = `path('${path}')`;
    shape.setAttribute('d', path);
    if (reduce) {
      layers.forEach(layer => layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' }));
    } else {
      outer.animate([{ transform: `scale(${nested ? 0.94 : 0.82})` }, { transform: 'scale(1)' }], {
        duration: nested ? 220 : 340,
        easing: POP
      });
      layers.forEach(layer =>
        layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: nested ? 120 : 160, easing: 'ease-out' })
      );
    }
    const first = rows.findIndex(usable);
    if (focusFirst && first >= 0) {
      setActive(first);
      rowRefs.current[first]?.focus({ preventScroll: true });
    } else {
      list.focus({ preventScroll: true });
    }
    return () => {
      aliveRef.current = false;
      window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!closing) return undefined;
    const outer = outerRef.current;
    const layers = [outer?.firstElementChild, glassRef.current, shapeRef.current, listRef.current].filter(Boolean);
    const duration = reduceRef.current ? 100 : 150;
    let done = false;
    const finish = () => {
      if (done || !aliveRef.current) return;
      done = true;
      callbacks.current.onExited?.();
    };
    if (outer && !reduceRef.current) {
      outer.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.96)' }], {
        duration,
        easing: 'ease-in',
        fill: 'forwards'
      });
    }
    layers.forEach(layer =>
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in', fill: 'forwards' })
    );
    const timer = window.setTimeout(finish, duration);
    return () => window.clearTimeout(timer);
  }, [closing]);

  useIsomorphicLayoutEffect(() => {
    const highlight = highlightRef.current;
    if (!highlight) return;
    const row = rowRefs.current[active];
    if (!row || blink) {
      if (blink) highlight.style.transition = 'none';
      highlight.style.opacity = '0';
      return;
    }
    const jump = highlight.style.opacity !== '1' || reduceRef.current;
    if (jump) highlight.style.transition = 'none';
    highlight.style.transform = `translateY(${row.offsetTop}px)`;
    highlight.style.height = `${row.offsetHeight}px`;
    highlight.style.opacity = '1';
    if (jump) {
      void highlight.offsetHeight;
      highlight.style.transition = '';
    }
  }, [active, blink]);

  const activate = index => {
    setActive(index);
    rowRefs.current[index]?.focus({ preventScroll: true });
  };

  const openSub = (index, keyboard) => {
    window.clearTimeout(timerRef.current);
    const frame = frameRef.current;
    const row = rowRefs.current[index];
    if (!frame || !row) return;
    setSub({
      index,
      keyboard,
      edge: { left: frame.left, right: frame.left + frame.width, top: frame.top + row.offsetTop }
    });
  };

  const closeSub = () => {
    window.clearTimeout(timerRef.current);
    setSub(null);
  };

  const choose = (index, keyboard) => {
    if (chosen) return;
    const row = rows[index];
    setChosen(true);
    setActive(index);
    window.clearTimeout(timerRef.current);
    if (reduceRef.current) {
      callbacks.current.onSelect?.(row, keyboard);
      return;
    }
    setBlink(true);
    window.setTimeout(() => aliveRef.current && setBlink(false), 70);
    window.setTimeout(() => aliveRef.current && callbacks.current.onSelect?.(row, keyboard), 150);
  };

  const enterRow = index => {
    if (chosen || active === index || !usable(rows[index])) return;
    activate(index);
    window.clearTimeout(timerRef.current);
    if (rows[index].items?.length) {
      if (sub?.index !== index) timerRef.current = window.setTimeout(() => openSub(index, false), 120);
    } else if (sub) {
      timerRef.current = window.setTimeout(closeSub, 220);
    }
  };

  const onKeyDown = event => {
    if (chosen) return;
    const { key } = event;
    const order = rows.flatMap((row, i) => (usable(row) ? [i] : []));
    let handled = true;
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      if (order.length) {
        const at = order.indexOf(active);
        let next = order[0];
        if (key === 'End') next = order[order.length - 1];
        else if (key === 'ArrowDown') next = order[(at + 1) % order.length];
        else if (key === 'ArrowUp') next = order[at <= 0 ? order.length - 1 : at - 1];
        if (sub) closeSub();
        activate(next);
      }
    } else if (key === 'ArrowRight' && rows[active]?.items?.length) {
      openSub(active, true);
    } else if ((key === 'ArrowLeft' || key === 'Escape') && nested) {
      callbacks.current.onBack?.();
    } else if (key === 'Escape' || key === 'Tab') {
      callbacks.current.onDismiss?.(true);
    } else {
      handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const subRow = sub ? rows[sub.index] : null;

  return (
    <>
      {createPortal(
        <div ref={outerRef} className="dock-menu" style={tokens} data-dock-menu="">
          <span className="dock-menu-shadow" />
          <span ref={glassRef} className="dock-menu-glass" />
          <svg ref={shapeRef} className="dock-menu-shape" aria-hidden="true">
            <path ref={pathRef} />
          </svg>
          <div
            ref={listRef}
            className="dock-menu-list"
            role="menu"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            onPointerEnter={() => onEnter?.()}
            onPointerLeave={() => {
              if (sub || chosen) return;
              setActive(-1);
              listRef.current?.focus({ preventScroll: true });
            }}
          >
            <span ref={highlightRef} className="dock-menu-highlight" />
            {rows.map((row, index) => {
              if (!row) return null;
              if (row.separator) return <span key={index} className="dock-menu-separator" role="separator" />;
              const lit = index === active && !blink;
              const submenu = Boolean(row.items?.length);
              return (
                <button
                  key={index}
                  ref={node => {
                    rowRefs.current[index] = node;
                  }}
                  type="button"
                  className="dock-menu-row"
                  role={row.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
                  aria-checked={row.checked !== undefined ? Boolean(row.checked) : undefined}
                  aria-disabled={row.disabled ? true : undefined}
                  aria-haspopup={submenu ? 'menu' : undefined}
                  aria-expanded={submenu ? sub?.index === index : undefined}
                  tabIndex={-1}
                  data-dock-row={index}
                  data-active={lit ? '' : undefined}
                  onPointerMove={() => enterRow(index)}
                  onPointerUp={() => {
                    if (!pressingRef?.current || !usable(row) || submenu) return;
                    pressingRef.current = false;
                    choose(index, false);
                  }}
                  onClick={event => {
                    if (chosen || !usable(row)) return;
                    if (submenu) openSub(index, event.detail === 0);
                    else choose(index, event.detail === 0);
                  }}
                >
                  {checks ? <span className="dock-menu-check">{row.checked ? <CheckGlyph /> : null}</span> : null}
                  {row.icon ? <span className="dock-menu-icon">{row.icon}</span> : null}
                  <span className="dock-menu-text">{row.label}</span>
                  {row.shortcut ? <span className="dock-menu-shortcut">{row.shortcut}</span> : null}
                  {submenu ? <span className="dock-menu-arrow"><ChevronGlyph /></span> : null}
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
      {sub && subRow?.items?.length ? (
        <DockMenu
          rows={subRow.items}
          label={subRow.label}
          edge={sub.edge}
          tokens={tokens}
          nested
          focusFirst={sub.keyboard}
          closing={closing}
          pressingRef={pressingRef}
          onSelect={onSelect}
          onDismiss={onDismiss}
          onBack={() => {
            closeSub();
            rowRefs.current[sub.index]?.focus({ preventScroll: true });
          }}
          onEnter={onEnter}
        />
      ) : null}
    </>
  );
}

export default function Dock({
  items = [],
  position = 'bottom',
  theme = 'light',
  baseItemSize = 50,
  magnification = 70,
  distance = 200,
  panelHeight = 68,
  gap = 10,
  roundness = 0.5,
  spring = { mass: 0.1, stiffness: 150, damping: 12 },
  bounce = true,
  autoHide = false,
  tiles = true,
  showLabels = true,
  showIndicators = true,
  showBadges = true,
  badgeColor = '#ff453a',
  accentColor = '#0a84ff',
  className = '',
  style
}) {
  const side = SIDES.includes(position) ? position : 'bottom';
  const vertical = side === 'left' || side === 'right';
  const wrapRef = useRef(null);
  const panelRef = useRef(null);
  const itemRefs = useRef([]);
  const pointerRef = useRef(null);
  const sizesRef = useRef([]);
  const velsRef = useRef([]);
  const rafRef = useRef(0);
  const lastTimeRef = useRef(0);
  const holdRef = useRef(0);
  const pressingRef = useRef(false);
  const [scale, setScale] = useState(1);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [nearEdge, setNearEdge] = useState(!autoHide);
  const [menuState, setMenuState] = useState(null);

  const actionIndices = items.flatMap((it, i) => (it && !it.separator ? [i] : []));
  const sepCount = items.filter(it => it && it.separator).length;

  const baseSize = baseItemSize * scale;
  const magSize = magnification * scale;
  const panelThickness = panelHeight * scale;
  const itemGap = gap * scale;
  const panelRadius = Math.round((panelThickness / 2) * clamp(roundness, 0, 1) + 6 * (1 - clamp(roundness, 0, 1)));
  const tileRadius = (s) => `${Math.round((s / 2) * clamp(roundness, 0, 1) + 6 * (1 - clamp(roundness, 0, 1)))}px`;

  const tokens = {
    ...(THEMES[theme] || THEMES.light),
    '--dock-badge': badgeColor,
    '--dock-accent': accentColor
  };

  useIsomorphicLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const fit = () => {
      const avail = vertical ? wrap.clientHeight - 24 : wrap.clientWidth - 24;
      if (avail <= 0) return;
      const needed = actionIndices.length * baseItemSize + sepCount * 8 + Math.max(0, items.length - 1) * gap + 16;
      setScale(needed > avail ? clamp(avail / needed, 0.55, 1) : 1);
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(wrap);
    return () => ro?.disconnect();
  }, [vertical, items.length, actionIndices.length, sepCount, baseItemSize, gap]);

  useEffect(() => {
    if (!autoHide) {
      setNearEdge(true);
      return undefined;
    }
    const parent = wrapRef.current?.parentElement;
    if (!parent) return undefined;
    const onMove = e => {
      const r = parent.getBoundingClientRect();
      const near =
        (side === 'bottom' && r.bottom - e.clientY <= EDGE + panelThickness) ||
        (side === 'top' && e.clientY - r.top <= EDGE + panelThickness) ||
        (side === 'left' && e.clientX - r.left <= EDGE + panelThickness) ||
        (side === 'right' && r.right - e.clientX <= EDGE + panelThickness);
      setNearEdge(near);
    };
    parent.addEventListener('pointermove', onMove);
    return () => parent.removeEventListener('pointermove', onMove);
  }, [autoHide, side, panelThickness]);

  const applyItemSize = useCallback((idx, size) => {
    const el = itemRefs.current[idx];
    if (!el) return;
    el.style.width = `${size.toFixed(2)}px`;
    el.style.height = `${size.toFixed(2)}px`;
    el.style.fontSize = `${Math.max(12, Math.round(size * 0.44))}px`;
    const tile = el.firstElementChild;
    if (tile) tile.style.borderRadius = tileRadius(size);
  }, [roundness]);

  useIsomorphicLayoutEffect(() => {
    actionIndices.forEach(idx => {
      if (!sizesRef.current[idx]) sizesRef.current[idx] = baseSize;
      if (velsRef.current[idx] == null) velsRef.current[idx] = 0;
      applyItemSize(idx, sizesRef.current[idx]);
    });
  }, [baseSize, items.length, applyItemSize]);

  const stepSpring = useCallback((now) => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const mass = Math.max(0.05, spring?.mass ?? 0.1);
    const stiffness = spring?.stiffness ?? 150;
    const damping = spring?.damping ?? 12;
    const elapsed = lastTimeRef.current ? clamp((now - lastTimeRef.current) / 1000, 0.004, 0.032) : 1 / 60;
    lastTimeRef.current = now;
    const subSteps = 10;
    const subDt = elapsed / subSteps;
    let moving = false;

    actionIndices.forEach(idx => {
      const el = itemRefs.current[idx];
      if (!el) return;
      let target = baseSize;
      if (!reduce && pointerRef.current !== null && magSize > baseSize) {
        const rect = el.getBoundingClientRect();
        const center = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
        const dist = Math.abs(pointerRef.current - center);
        if (dist < distance) {
          const factor = Math.pow(Math.cos((dist / distance) * (Math.PI / 2)), 1.5);
          target = baseSize + (magSize - baseSize) * factor;
        }
      }
      target = clamp(target, baseSize, magSize);
      if (reduce) {
        sizesRef.current[idx] = target;
        velsRef.current[idx] = 0;
        applyItemSize(idx, target);
        return;
      }
      let cur = clamp(sizesRef.current[idx] ?? baseSize, baseSize, magSize);
      let vel = velsRef.current[idx] ?? 0;
      for (let s = 0; s < subSteps; s++) {
        const acc = (-stiffness * (cur - target) - damping * vel) / mass;
        vel += acc * subDt;
        cur += vel * subDt;
      }
      cur = clamp(cur, baseSize, magSize);
      if ((cur === baseSize && vel < 0) || (cur === magSize && vel > 0)) vel = 0;
      sizesRef.current[idx] = cur;
      velsRef.current[idx] = vel;
      applyItemSize(idx, cur);
      if (Math.abs(cur - target) > 0.15 || Math.abs(vel) > 0.15) moving = true;
    });

    if (moving) rafRef.current = window.requestAnimationFrame(stepSpring);
    else {
      rafRef.current = 0;
      lastTimeRef.current = 0;
    }
  }, [actionIndices, baseSize, magSize, distance, vertical, spring, applyItemSize]);

  const kickSpring = useCallback(() => {
    if (!rafRef.current) {
      lastTimeRef.current = 0;
      rafRef.current = window.requestAnimationFrame(stepSpring);
    }
  }, [stepSpring]);

  useEffect(() => () => window.cancelAnimationFrame(rafRef.current), []);

  const closeMenu = useCallback((returnFocus = false) => {
    setMenuState(prev => {
      if (!prev) return null;
      return { ...prev, closing: true, returnFocus };
    });
  }, []);

  useEffect(() => {
    if (!menuState || menuState.closing) return undefined;
    const onDown = e => {
      if (e.target?.closest?.('[data-dock-menu]')) return;
      if (e.target?.closest?.(`[data-dock-menu-trigger="${menuState.index}"]`)) return;
      closeMenu(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [menuState, closeMenu]);

  const openMenuFor = (index, keyboard = false) => {
    const item = items[index];
    const el = itemRefs.current[index];
    if (!item?.menu?.length || !el) return;
    const rect = el.getBoundingClientRect();
    let x = rect.left + rect.width / 2;
    let y = rect.top + rect.height / 2;
    if (side === 'bottom') y = rect.top - MENU_GAP;
    else if (side === 'top') y = rect.bottom + MENU_GAP;
    else if (side === 'left') x = rect.right + MENU_GAP;
    else if (side === 'right') x = rect.left - MENU_GAP;
    setMenuState({ index, rows: item.menu, label: item.label, point: { x, y }, keyboard, closing: false });
  };

  const hopItem = index => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const el = itemRefs.current[index];
    if (!bounce || reduce || !el) return;
    const dist = Math.round(baseSize * HOP);
    const axis = side === 'left' ? `translateX(${dist}px)` : side === 'right' ? `translateX(-${dist}px)` : side === 'top' ? `translateY(${dist}px)` : `translateY(-${dist}px)`;
    el.animate(
      [{ transform: 'translate(0,0)' }, { transform: axis, offset: 0.42 }, { transform: 'translate(0,0)' }],
      { duration: HOP_TIME * 1000, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  };

  const hidden = autoHide && !nearEdge && !hovered && !focused && !menuState;

  return (
    <div
      ref={wrapRef}
      className="dock-wrap"
      data-pos={side}
      data-tiles={tiles ? 'true' : 'false'}
      data-hidden={hidden ? 'true' : 'false'}
      style={tokens}
    >
      <nav
        ref={panelRef}
        className={`dock-panel ${className}`.trim()}
        aria-label="Primary navigation"
        style={{
          borderRadius: `${panelRadius}px`,
          gap: `${itemGap}px`,
          ...(vertical ? { width: `${panelThickness}px` } : { height: `${panelThickness}px` }),
          ...style
        }}
        onPointerEnter={() => setHovered(true)}
        onPointerMove={e => {
          pointerRef.current = vertical ? e.clientY : e.clientX;
          kickSpring();
        }}
        onPointerLeave={() => {
          setHovered(false);
          pointerRef.current = null;
          kickSpring();
        }}
        onFocus={() => setFocused(true)}
        onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
        }}
      >
        {items.map((item, index) => {
          if (!item) return null;
          if (item.separator) return <span key={`sep-${index}`} className="dock-separator" role="separator" />;
          const active = Boolean(item.active);
          const badge = showBadges && hasBadge(item.badge);
          return (
            <button
              key={item.label || index}
              ref={node => { itemRefs.current[index] = node; }}
              type="button"
              className={`dock-item ${item.className || ''}`.trim()}
              data-dock-menu-trigger={index}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              data-active={active ? 'true' : 'false'}
              style={{ width: `${baseSize}px`, height: `${baseSize}px`, fontSize: `${Math.max(12, Math.round(baseSize * 0.44))}px` }}
              onPointerDown={e => {
                if (e.button !== 0 || !item.menu?.length) return;
                window.clearTimeout(holdRef.current);
                holdRef.current = window.setTimeout(() => {
                  pressingRef.current = true;
                  openMenuFor(index, false);
                }, HOLD_TIME);
              }}
              onPointerUp={() => window.clearTimeout(holdRef.current)}
              onPointerCancel={() => window.clearTimeout(holdRef.current)}
              onContextMenu={e => {
                if (!item.menu?.length) return;
                e.preventDefault();
                openMenuFor(index, false);
              }}
              onKeyDown={e => {
                if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) && item.menu?.length) {
                  e.preventDefault();
                  openMenuFor(index, true);
                }
              }}
              onClick={e => {
                if (pressingRef.current) { pressingRef.current = false; return; }
                hopItem(index);
                if (item.openMenuOnClick && item.menu?.length) {
                  if (menuState && !menuState.closing && menuState.index === index) closeMenu(false);
                  else openMenuFor(index, e.detail === 0);
                  return;
                }
                item.onClick?.();
              }}
            >
              <span className="dock-tile" style={{ borderRadius: tileRadius(baseSize) }}>
                <span className="dock-icon">{item.icon}</span>
              </span>
              {showLabels && item.label ? <span className="dock-label">{item.label}</span> : null}
              {showIndicators && active ? <span className="dock-dot" /> : null}
              {badge ? (
                <span className="dock-badge" data-dot={item.badge === true ? 'true' : 'false'}>
                  {item.badge === true ? '' : item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
      {menuState ? (
        <DockMenu
          rows={menuState.rows}
          label={menuState.label}
          side={side}
          point={menuState.point}
          tokens={tokens}
          focusFirst={menuState.keyboard}
          closing={menuState.closing}
          pressingRef={pressingRef}
          onSelect={row => {
            closeMenu(false);
            row.onClick?.();
          }}
          onDismiss={kb => closeMenu(Boolean(kb))}
          onExited={() => {
            const ret = menuState.returnFocus ? menuState.index : -1;
            setMenuState(null);
            if (ret >= 0) itemRefs.current[ret]?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </div>
  );
}
