const layoutKey = 'lc-desktop-layout';
const shortcut = '[data-desktop-shortcut],[data-my-cloud]';
const shortcutId = link => link.dataset.desktopShortcut || 'cloud';

function launchDemo(trigger) {
  let dialog = document.querySelector('[data-demo-player]');
  if (!dialog) {
    const styles = document.createElement('link');
    styles.rel = 'stylesheet';
    styles.href = trigger.dataset.openDemo;
    document.head.append(styles);
    dialog = document.createElement('dialog');
    dialog.className = 'demo-player';
    dialog.setAttribute('data-demo-player', '');
    dialog.setAttribute('aria-labelledby', 'demo-title');
    dialog.innerHTML = `<header><h2 id="demo-title">LocalCloud demo</h2><button type="button" autofocus aria-label="Close demo">×</button></header>
      <video controls playsinline preload="none" width="1280" height="720" aria-labelledby="demo-title"></video>
      <p><a target="_blank" rel="noopener noreferrer">Open video ↗</a></p>`;
    dialog.querySelector('a').href = trigger.href;
    const close = () => dialog.close();
    dialog.querySelector('button').addEventListener('click', close);
    document.addEventListener('lc:page-mounted', close);
    window.addEventListener('lc:view-change', close);
    window.addEventListener('lc:audience-change', close);
    const video = dialog.querySelector('video');
    dialog.addEventListener('close', () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    });
    document.body.append(dialog);
  }
  if (dialog.open) return;
  dialog.showModal();
  const video = dialog.querySelector('video');
  video.src = trigger.href;
  video.play().catch(() => {});
}

const shell = document.querySelector('[data-desktop-shell]');
shell.desktopAction = trigger => {
  if (trigger?.dataset.openDemo) return launchDemo(trigger);
  const layout = shell.shortcutLayout ??= setupLayout(shell);
  if (trigger?.hasAttribute('data-reset-layout')) layout.reset();
};

function setupLayout(root) {
  const rails = [...root.querySelectorAll('.desktop-shortcuts')];
  const links = rail => [...rail.children].filter(link => link.matches(shortcut));
  const defaults = rails.map(links);
  const byId = new Map(defaults.flat().map(link => [shortcutId(link), link]));
  const currentLayout = () => rails.map(rail => links(rail).map(shortcutId));
  const resetButton = root.querySelector('[data-reset-layout]');

  function updateResetButton() {
    if (!resetButton) return;
    try {
      resetButton.hidden = !localStorage.getItem(layoutKey);
    } catch {
      resetButton.hidden = true;
    }
  }

  function restore(stored) {
    const seen = new Set();
    if (Array.isArray(stored)) rails.forEach((rail, side) => {
      if (!Array.isArray(stored[side])) return;
      for (const id of stored[side]) {
        const link = byId.get(id);
        if (!link || seen.has(link)) continue;
        seen.add(link);
        rail.append(link);
      }
    });
    defaults.forEach((group, side) => rails[side].append(...group.filter(link => !seen.has(link))));
    updateResetButton();
  }
  try { restore(JSON.parse(localStorage.getItem(layoutKey))); } catch {}

  let drag, indicator, statusEl;
  let dragJustEnded = false;

  const directions = { ArrowLeft: ['←', 'Move left'], ArrowUp: ['↑', 'Move up'], ArrowDown: ['↓', 'Move down'], ArrowRight: ['→', 'Move right'] };
  const name = link => link.querySelector('span')?.textContent.trim() || link.textContent.trim();
  const write = value => {
    try {
      if (value) localStorage.setItem(layoutKey, JSON.stringify(currentLayout()));
      else localStorage.removeItem(layoutKey);
    } catch {}
    updateResetButton();
  };

  if (resetButton) {
    resetButton.addEventListener('click', () => {
      restore(null);
      write(false);
      announce('Default shortcut layout restored.');
    });
  }

  function announce(text) {
    if (!statusEl) {
      statusEl = document.createElement('span');
      statusEl.className = 'sr-only';
      statusEl.setAttribute('role', 'status');
      statusEl.setAttribute('aria-live', 'polite');
      root.append(statusEl);
    }
    statusEl.textContent = text;
  }

  function destination(link, key) {
    if (!link) return;
    const side = rails.indexOf(link.parentElement);
    const group = links(rails[side]);
    const index = group.indexOf(link);
    if (key === 'ArrowLeft' && side === 1) return [0, index];
    if (key === 'ArrowRight' && side === 0) return [1, index];
    if (key === 'ArrowUp' && index > 0) return [side, index - 1];
    if (key === 'ArrowDown' && index < group.length - 1) return [side, index + 1];
  }

  function move(link, side, index) {
    const rail = rails[side];
    const siblings = links(rail).filter(candidate => candidate !== link);
    rail.insertBefore(link, siblings[index] ?? null);
    const position = links(rail).indexOf(link) + 1;
    announce(`${name(link)} moved to the ${side ? 'right' : 'left'}, position ${position}.`);
    write(true);
  }

  function clearDrag() {
    if (drag?.link) {
      drag.link.classList.remove('is-dragging');
      drag.link.style.transform = '';
      drag.link.style.zIndex = '';
      drag.link.style.pointerEvents = '';
      if (drag.pointer != null && drag.link.hasPointerCapture?.(drag.pointer)) {
        try { drag.link.releasePointerCapture(drag.pointer); } catch {}
      }
    }
    document.body.classList.remove('is-dragging-icon');
    rails.forEach(rail => rail.classList.remove('is-drop-target'));
    indicator?.remove();
    drag = undefined;
  }

  root.addEventListener('click', event => {
    if (dragJustEnded && event.target.closest(shortcut)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && drag?.active) {
      event.preventDefault();
      clearDrag();
      return;
    }
    const link = event.target.closest(shortcut);
    if (!link || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    const target = destination(link, event.key);
    if (target) { move(link, ...target); link.focus(); }
  });

  root.addEventListener('dragstart', event => {
    if (event.target.closest(shortcut)) event.preventDefault();
  });

  root.addEventListener('pointerdown', event => {
    const link = event.target.closest(shortcut);
    if (link && event.button === 0 && !drag) {
      drag = {
        link,
        pointer: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        active: false,
      };
    }
  });

  window.addEventListener('pointermove', event => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    if (!drag.active) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.active = true;
      try { drag.link.setPointerCapture(event.pointerId); } catch {}
      drag.link.classList.add('is-dragging');
      document.body.classList.add('is-dragging-icon');
      if (!indicator) {
        indicator = document.createElement('div');
        indicator.className = 'desktop-drop-indicator';
        indicator.setAttribute('aria-hidden', 'true');
      }
    }

    drag.link.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.06)`;

    const element = document.elementFromPoint(event.clientX, event.clientY);
    const targetRail = element?.closest('.desktop-shortcuts');
    rails.forEach(rail => rail.classList.toggle('is-drop-target', rail === targetRail));

    if (targetRail) {
      const remaining = links(targetRail).filter(candidate => candidate !== drag.link);
      const target = element?.closest(shortcut);
      if (target && target !== drag.link && remaining.includes(target)) {
        const bounds = target.getBoundingClientRect();
        if (event.clientY > bounds.top + bounds.height / 2) {
          target.after(indicator);
        } else {
          target.before(indicator);
        }
      } else if (!targetRail.contains(indicator)) {
        targetRail.append(indicator);
      }
    } else {
      indicator?.remove();
    }
  });

  function finishDrag(event) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const { link, active } = drag;

    if (!active) {
      clearDrag();
      return;
    }

    dragJustEnded = true;
    setTimeout(() => { dragJustEnded = false; }, 120);

    const element = document.elementFromPoint(event.clientX, event.clientY);
    const targetRail = element?.closest('.desktop-shortcuts') || indicator?.parentElement?.closest('.desktop-shortcuts');
    const side = rails.indexOf(targetRail);

    let dropIndex = -1;
    if (side >= 0) {
      const remaining = links(rails[side]).filter(candidate => candidate !== link);
      if (indicator && indicator.parentElement === rails[side]) {
        const children = [...rails[side].children];
        const indicatorIndex = children.indexOf(indicator);
        dropIndex = remaining.filter(item => children.indexOf(item) < indicatorIndex).length;
      } else {
        const target = element?.closest(shortcut);
        if (target && target !== link && remaining.includes(target)) {
          const bounds = target.getBoundingClientRect();
          dropIndex = remaining.indexOf(target);
          if (event.clientY > bounds.top + bounds.height / 2) dropIndex++;
        } else {
          dropIndex = remaining.length;
        }
      }
    }

    clearDrag();

    if (side >= 0 && dropIndex >= 0) {
      move(link, side, dropIndex);
    }
  }

  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', event => {
    if (drag?.pointer === event.pointerId) clearDrag();
  });

  return {
    reset() {
      restore(null);
      write(false);
      announce('Default shortcut layout restored.');
    }
  };
}
