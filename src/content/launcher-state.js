(() => {
  const root = (globalThis.TOEFLMistakeBank ||= {});
  const STORAGE_KEY = "tmb_launcher_state_v1";
  const EDGE_GAP = 12;

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), Math.max(min, max));
  }

  function clampPosition(launcher, x, y) {
    const rect = launcher.getBoundingClientRect();
    return {
      x: clamp(x, EDGE_GAP, window.innerWidth - rect.width - EDGE_GAP),
      y: clamp(y, EDGE_GAP, window.innerHeight - rect.height - EDGE_GAP)
    };
  }

  function applyPosition(launcher, position) {
    const next = clampPosition(launcher, position.x, position.y);
    launcher.style.left = `${next.x}px`;
    launcher.style.top = `${next.y}px`;
    launcher.style.right = "auto";
    launcher.style.bottom = "auto";
    launcher.dataset.menuPlacement = next.y < 260 ? "below" : "above";
    return next;
  }

  async function readState() {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      return result[STORAGE_KEY] || null;
    } catch {
      return null;
    }
  }

  async function writeState(state) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: state });
    } catch {
      // The launcher remains usable even if extension storage is unavailable.
    }
  }

  function setCollapsed(launcher, collapsed) {
    launcher.dataset.collapsed = String(collapsed);
    const label = launcher.querySelector(".tmb-launcher-label");
    label.textContent = collapsed ? "TM" : "收进题库";
    launcher.querySelector("#tmb-launcher-button").title = collapsed
      ? "展开 TOEFL Mistake Bank"
      : "打开 TOEFL Mistake Bank";
  }

  async function initialize(
    launcher,
    { button, menu, collapseButton, onToggleMenu, onCloseMenu }
  ) {
    let state = (await readState()) || {
      x: window.innerWidth - launcher.offsetWidth - 22,
      y: window.innerHeight - launcher.offsetHeight - 22,
      collapsed: false
    };
    setCollapsed(launcher, Boolean(state.collapsed));
    state = { ...state, ...applyPosition(launcher, state) };

    let pointer = null;
    let suppressClick = false;

    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const rect = launcher.getBoundingClientRect();
      pointer = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        moved: false
      };
      button.setPointerCapture?.(event.pointerId);
    });

    button.addEventListener("pointermove", (event) => {
      if (!pointer || event.pointerId !== pointer.id) return;
      const distance = Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY);
      if (distance < 5 && !pointer.moved) return;
      pointer.moved = true;
      suppressClick = true;
      launcher.classList.add("tmb-is-dragging");
      state = {
        ...state,
        ...applyPosition(launcher, {
          x: event.clientX - pointer.offsetX,
          y: event.clientY - pointer.offsetY
        })
      };
    });

    const endDrag = async (event) => {
      if (!pointer || event.pointerId !== pointer.id) return;
      const moved = pointer.moved;
      pointer = null;
      launcher.classList.remove("tmb-is-dragging");
      if (moved) await writeState(state);
    };
    button.addEventListener("pointerup", endDrag);
    button.addEventListener("pointercancel", endDrag);

    button.addEventListener("click", () => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (launcher.dataset.collapsed === "true") {
        state.collapsed = false;
        setCollapsed(launcher, false);
        state = { ...state, ...applyPosition(launcher, state) };
        writeState(state);
        return;
      }
      onToggleMenu();
    });

    collapseButton.addEventListener("click", () => {
      onCloseMenu();
      state.collapsed = true;
      setCollapsed(launcher, true);
      state = { ...state, ...applyPosition(launcher, state) };
      writeState(state);
    });

    window.addEventListener("resize", () => {
      state = { ...state, ...applyPosition(launcher, state) };
      writeState(state);
    });

    menu.addEventListener("pointerdown", (event) => event.stopPropagation());
  }

  root.launcherState = { STORAGE_KEY, applyPosition, clampPosition, initialize };
})();
