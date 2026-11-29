/* Main application controller for 12-chapter 三峡大学《架空输电线路设计》 3D interactive course. */
(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const CURRICULUM = window.CURRICULUM;
  const SAG_MODEL = window.SAG_MODEL;
  const STATE_SOLVER = window.STATE_SOLVER;
  const COURSE_META = window.COURSE_META;
  const SOURCES = window.SOURCES || [];

  const SPEEDS = [1, 1.5, 2];

  const state = {
    lessonId: 'ch01',
    phaseIdx: 0,
    stepIdx: 0,
    tab: 'steps', // 'steps' | 'why' | 'tips'
    playing: true,
    speedIdx: 0,
    stepProgress: 0,
    guideCollapsed: false,
    // Chapter 4 Sag Lab state
    sagX: 100,
    sagTerrain: 'ridge',
    sagView: '3d', // '3d' | '2d'
    sagShowDatum: true,
    sagShowRulers: true,
    sagUnequal: false,
    quiz: null, // null | { stage: 'sag'|'clear'|'done', answers: number[] }
    savedSag: null,
    // Chapter 5 State Solver state
    weatherPreset: 'avg',
    spanBracket: 'none',
    // Explore state (ch01 & ch12)
    exploreItemId: null,
    exploreFeatureIdx: -1,
    visitedExplore: new Set(),
    showForcePath: true,
    showCurrentPath: true,
    clearanceCase: 'power',
    clearanceWindSide: 1,
    spatialAngle: 20,
    drumTier: 0,
    jumperLocal: false,
    // Modals
    lessonTopicFilter: 'all',
    sourceGroupFilter: 'all'
  };

  let engine = null;
  let profile2d = null;
  let lastTick = performance.now();
  const tagNodes = new Map();

  function resolveLessonId(raw) {
    if (!raw) return 'ch01';
    if (CURRICULUM.lessons[raw]) return raw;
    if (CURRICULUM.aliases && CURRICULUM.aliases[raw]) return CURRICULUM.aliases[raw];
    return 'ch01';
  }

  function currentLesson() {
    return CURRICULUM.lessons[state.lessonId] || CURRICULUM.lessons.ch01;
  }

  function currentPhase() {
    const lesson = currentLesson();
    if (lesson.mode !== 'steps') return null;
    return lesson.phases[state.phaseIdx] || lesson.phases[0];
  }

  function currentStep() {
    const phase = currentPhase();
    if (!phase) return null;
    return phase.steps[state.stepIdx] || phase.steps[0];
  }

  function currentExploreItem() {
    const lesson = currentLesson();
    if (lesson.mode !== 'explore') return null;
    return lesson.items.find(it => it.id === state.exploreItemId) || lesson.items[0];
  }

  function showNotice(msg) {
    const el = byId('notice');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  /* ---------------- Responsive Layout & Plate Geometry ---------------- */
  function updateLayoutMode() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    let mode = 'wide';
    if (w < 820 || (w < 960 && h > w * 1.1)) mode = 'portrait';
    else if (h < 680) mode = 'short';
    else if (w < 1260) mode = 'compact';
    document.documentElement.setAttribute('data-layout', mode);

    if (engine) {
      if (mode === 'wide') engine.setFramingOffset(state.guideCollapsed ? 0 : 145, 32);
      else if (mode === 'compact') engine.setFramingOffset(state.guideCollapsed ? 0 : 110, 26);
      else if (mode === 'short') engine.setFramingOffset(state.guideCollapsed ? 0 : 120, 24);
      else engine.setFramingOffset(0, 0);
      engine.resize();
    }
    if (profile2d && state.lessonId === 'ch04' && state.sagView === '2d') drawSag2D();
    drawLessonPlate();
    positionPhaseCursor();
  }

  function drawLessonPlate() {
    const bar = byId('lessonBar');
    const path = byId('lessonPlatePath');
    const titleBtn = byId('lessonSwitchBtn');
    if (!bar || !path || !titleBtn) return;
    const w = bar.clientWidth;
    const h = bar.clientHeight;
    if (w < 40 || h < 40) return;

    const notchW = Math.min(w - 40, titleBtn.offsetLeft + titleBtn.offsetWidth + 24);
    const notchTop = 2;
    const deckTop = 44;
    const r = 12;

    const d = [
      `M 0,${h}`,
      `V ${notchTop + r}`,
      `Q 0,${notchTop} ${r},${notchTop}`,
      `H ${notchW - r}`,
      `Q ${notchW},${notchTop} ${notchW + r * 0.7},${notchTop + r}`,
      `L ${notchW + r * 1.6},${deckTop - r * 0.4}`,
      `Q ${notchW + r * 2.1},${deckTop} ${notchW + r * 3.1},${deckTop}`,
      `H ${w - r}`,
      `Q ${w},${deckTop} ${w},${deckTop + r}`,
      `V ${h}`,
      `Z`
    ].join(' ');
    path.setAttribute('d', d);
  }

  function positionPhaseCursor() {
    const cardsEl = byId('lessonCards');
    const cursor = byId('lessonCursor');
    const active = cardsEl.querySelector('.lstep.is-current');
    if (!active || !cursor) {
      if (cursor) cursor.style.opacity = '0';
      return;
    }
    cursor.style.opacity = '1';
    cursor.style.width = active.offsetWidth + 'px';
    cursor.style.transform = `translateX(${active.offsetLeft - 2}px)`;
    active.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }

  function positionTabsInk() {
    const ink = byId('tabsInk');
    const idx = state.tab === 'steps' ? 0 : state.tab === 'why' ? 1 : 2;
    ink.style.transform = `translateX(${idx * 100}%)`;
    document.querySelectorAll('.tabs__tab').forEach(btn => {
      const isAct = btn.dataset.tab === state.tab;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
  }

  /* ---------------- 3D Projection (Callout & Explore Tags) ---------------- */
  function handleProject({ callout, tags, width, height }) {
    const layout = document.documentElement.getAttribute('data-layout');
    const isPortrait = layout === 'portrait';

    const tagsContainer = byId('tags');
    if (!tags.length || (state.lessonId === 'ch04' && state.sagView === '2d')) {
      tagsContainer.innerHTML = '';
      tagNodes.clear();
    } else {
      const activeIds = new Set();
      tags.forEach(t => {
        activeIds.add(t.id);
        let node = tagNodes.get(t.id);
        if (!node) {
          const endpoint = t.id.startsWith('ruler-');
          node = document.createElement(endpoint ? 'span' : 'button');
          if (!endpoint) node.type = 'button';
          node.className = 'tag';
          node.textContent = t.name;
          if (!endpoint) node.addEventListener('click', () => selectExploreItem(t.id));
          tagsContainer.appendChild(node);
          tagNodes.set(t.id, node);
        }
        if (!t.pt || t.pt.x < 18 || t.pt.x > width - 18 || t.pt.y < 18 || t.pt.y > height - 18) {
          node.hidden = true;
          return;
        }
        node.hidden = false;
        node.style.left = t.pt.x.toFixed(1) + 'px';
        node.style.top = t.pt.y.toFixed(1) + 'px';
        const isSel = state.exploreItemId === t.id;
        node.classList.toggle('is-active', isSel);
        node.classList.toggle('is-dim', state.lessonId !== 'ch01' && Boolean(state.exploreItemId && !isSel));
        node.classList.toggle('tower-label', state.lessonId === 'ch01');
        node.classList.toggle('tower-label--right', state.lessonId === 'ch01' && ['shield','ruler-steel'].includes(t.id));
        node.classList.toggle('ruler-live', t.id === 'ruler-live');
        node.classList.toggle('ruler-steel', t.id === 'ruler-steel');
        node.classList.toggle('is-visited', state.visitedExplore.has(t.id));
      });
      for (const [id, node] of tagNodes.entries()) {
        if (!activeIds.has(id)) {
          node.remove();
          tagNodes.delete(id);
        }
      }
    }

    const cWrap = byId('callout');
    if (!callout || !callout.pt || (state.lessonId === 'ch04' && state.sagView === '2d')) {
      cWrap.hidden = true;
      return;
    }

    const px = callout.pt.x;
    const py = callout.pt.y;
    if (px < 10 || px > width - 10 || py < 10 || py > height - 10) {
      cWrap.hidden = true;
      return;
    }

    cWrap.hidden = false;
    const dot = cWrap.querySelector('.callout__dot');
    const lbl = byId('calloutLabel');
    const bgPath = cWrap.querySelector('.callout__stroke-bg');
    const fgPath = cWrap.querySelector('.callout__stroke-fg');

    if (lbl.textContent !== callout.label) lbl.textContent = callout.label;

    const rightMargin = isPortrait ? 14 : state.guideCollapsed ? 320 : 548;
    const bottomMargin = isPortrait ? 14 : 176;
    const topMargin = isPortrait ? 58 : 102;
    const safeRight = Math.max(220, width - rightMargin);
    const lblW = lbl.offsetWidth || 180;

    const goLeft = px + 56 + lblW > safeRight && px - 56 - lblW > 20;
    const dir = goLeft ? -1 : 1;
    const elbowX = Math.max(20, Math.min(safeRight - 20, px + dir * 28));
    const elbowY = Math.max(topMargin, Math.min(height - bottomMargin, py - 30));
    const endX = Math.max(20, Math.min(safeRight - (goLeft ? 0 : lblW), elbowX + dir * 26));

    dot.style.left = px.toFixed(1) + 'px';
    dot.style.top = py.toFixed(1) + 'px';

    const d = `M ${px.toFixed(1)},${py.toFixed(1)} L ${elbowX.toFixed(1)},${elbowY.toFixed(1)} L ${endX.toFixed(1)},${elbowY.toFixed(1)}`;
    bgPath.setAttribute('d', d);
    fgPath.setAttribute('d', d);

    lbl.style.top = elbowY.toFixed(1) + 'px';
    lbl.style.left = (goLeft ? endX - lblW : endX).toFixed(1) + 'px';
  }

  /* ---------------- Lesson Loading & UI Rendering ---------------- */
  function updateUrl(lessonId, replace = false) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('lesson', lessonId);
      if (replace) history.replaceState({ lessonId }, '', url.toString());
      else history.pushState({ lessonId }, '', url.toString());
    } catch {
      // ignore on file://
    }
  }

  function loadLesson(rawId, pushUrl = true) {
    const lessonId = resolveLessonId(rawId);
    state.lessonId = lessonId;
    state.phaseIdx = 0;
    state.stepIdx = 0;
    state.stepProgress = 0;
    state.tab = 'steps';
    state.quiz = null;
    state.savedSag = null;
    state.exploreFeatureIdx = -1;

    const lesson = currentLesson();
    state.playing = lesson.mode === 'steps';
    if (lesson.mode === 'explore') {
      state.exploreItemId = lesson.items[0].id;
      state.visitedExplore.add(state.exploreItemId);
    } else {
      state.exploreItemId = null;
    }

    if (pushUrl) updateUrl(lessonId);

    document.querySelectorAll('.sidebar__item[data-lesson]').forEach(el => {
      const active = el.dataset.lesson === lessonId;
      el.classList.toggle('is-active', active);
      if (active) {
        el.setAttribute('aria-current', 'page');
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else el.removeAttribute('aria-current');
    });

    byId('playerBar').classList.toggle('is-explore', lesson.mode === 'explore');
    byId('sagViewSwitch').hidden = lessonId !== 'ch04';
    if (lessonId !== 'ch04') setSagView('3d', true);

    byId('statusName').textContent = `第 ${lesson.order} 章 · ${lesson.title}`;
    byId('statusIcon').innerHTML = `<svg><use href="#ico-${lesson.icon}"/></svg>`;
    byId('lessonSwitchText').textContent = `第 ${lesson.order} 章：${lesson.title}`;
    byId('guideBadge').textContent = lesson.badge;

    // Next chapter button
    const idx = CURRICULUM.order.indexOf(lessonId);
    const nextId = CURRICULUM.order[(idx + 1) % CURRICULUM.order.length];
    const nextLesson = CURRICULUM.lessons[nextId];
    byId('nextChapterText').textContent =
      idx === CURRICULUM.order.length - 1
        ? `回到第一章：${nextLesson.title}`
        : `下一章（第 ${nextLesson.order} 章）：${nextLesson.title}`;
    byId('nextChapterBtn').dataset.nextId = nextId;

    if (engine) {
      engine.loadLesson(lessonId, lesson.defaultCamera);
      engine.setTags([]);
    }

    renderBottomStrip();
    syncSceneToCurrentStep(true);
    renderGuidePanel();
    updateStatusProgress();
    updatePlayButton();
    updateLayoutMode();
  }

  function renderBottomStrip() {
    const lesson = currentLesson();
    const cardsEl = byId('lessonCards');
    const cursor = byId('lessonCursor');
    cardsEl.querySelectorAll('.lstep').forEach(n => n.remove());

    if (lesson.mode === 'steps') {
      lesson.phases.forEach((ph, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lstep';
        const isCurrent = idx === state.phaseIdx;
        const isDone = idx < state.phaseIdx;
        btn.classList.toggle('is-current', isCurrent);
        btn.classList.toggle('is-done', isDone);
        btn.innerHTML = `
          <span class="lstep__top">
            <span class="lstep__num">0${idx + 1}</span>
            <span class="lstep__status">${isDone ? '<svg><use href="#ico-check"/></svg>' : idx + 1}</span>
          </span>
          <span class="lstep__label">${ph.shortTitle || ph.title}</span>
          <span class="lstep__sub">${ph.steps.length} 个动作</span>
        `;
        btn.addEventListener('click', () => {
          state.phaseIdx = idx;
          state.stepIdx = 0;
          state.stepProgress = 0;
          state.playing = true;
          if (state.quiz) exitQuizMode();
          syncSceneToCurrentStep(false);
          renderBottomStrip();
          renderGuidePanel();
          updateStatusProgress();
          updatePlayButton();
        });
        cardsEl.appendChild(btn);
      });
    } else {
      lesson.items.forEach((it, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lstep';
        const isCurrent = it.id === state.exploreItemId;
        const isDone = state.visitedExplore.has(it.id);
        btn.classList.toggle('is-current', isCurrent);
        btn.classList.toggle('is-done', isDone && !isCurrent);
        btn.innerHTML = `
          <span class="lstep__top">
            <span class="lstep__num">0${idx + 1}</span>
            <span class="lstep__status">${isDone ? '<svg><use href="#ico-check"/></svg>' : '?'}</span>
          </span>
          <span class="lstep__label">${it.shortName}</span>
          <span class="lstep__sub">${it.role}</span>
        `;
        btn.addEventListener('click', () => selectExploreItem(it.id));
        cardsEl.appendChild(btn);
      });
    }

    cardsEl.appendChild(cursor);
    requestAnimationFrame(positionPhaseCursor);

    if (lesson.mode === 'steps') {
      byId('btnPrev').disabled = state.phaseIdx === 0 && state.stepIdx === 0;
      byId('btnNext').disabled = false;
    } else {
      const idx = lesson.items.findIndex(it => it.id === state.exploreItemId);
      byId('btnPrev').disabled = idx <= 0;
      byId('btnNext').disabled = idx >= lesson.items.length - 1;
    }
  }

  function updateStatusProgress() {
    const lesson = currentLesson();
    if (lesson.mode === 'steps') {
      const total = lesson.phases.length;
      const done = state.phaseIdx + 1;
      byId('statusCounter').textContent = `${done}/${total}`;
      byId('statusProgressFill').style.width = Math.round((done / total) * 100) + '%';
    } else {
      const total = lesson.items.length;
      const done = lesson.items.filter(it => state.visitedExplore.has(it.id)).length;
      byId('statusCounter').textContent = `${done}/${total}`;
      byId('statusProgressFill').style.width = Math.round((done / total) * 100) + '%';
    }
  }

  function renderStateDock() {
    const pills = byId('statePills');
    pills.innerHTML = STATE_SOLVER.order
      .map(id => {
        const p = STATE_SOLVER.presets[id];
        return `<button type="button" class="state-pill ${state.weatherPreset === id ? 'is-active' : ''}" data-weather="${id}">${p.short}</button>`;
      })
      .join('');
    pills.querySelectorAll('.state-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        state.weatherPreset = btn.dataset.weather;
        state.playing = false;
        updatePlayButton();
        renderStateDock();
        if (engine) engine.applyState({ weather: state.weatherPreset, showSpanBracket: state.spanBracket });
        if (state.tab === 'why') renderGuidePanel();
      });
    });

    const solved = STATE_SOLVER.solve(state.weatherPreset);
    byId('stateSigma').textContent = solved.sigma.toFixed(1) + ' MPa';
    byId('stateLoad').textContent = solved.g.toFixed(3);
    byId('stateSag').textContent = solved.sag.toFixed(2) + ' m';
    byId('stateNote').textContent = `主档 ${STATE_SOLVER.l} m，档中竖向弧垂 ${solved.verticalSag.toFixed(2)} m，横向偏移 ${solved.transverseSag.toFixed(2)} m。${solved.note}`;
    const safetyFactor = STATE_SOLVER.ratedBreakingForce / (solved.sigma * STATE_SOLVER.area);
    if (safetyFactor < 2.5) {
      byId('stateNote').textContent += ` 本组初始条件下，最低点张力 ${(solved.sigma * STATE_SOLVER.area / 1000).toFixed(2)} kN，对应安全系数 ${safetyFactor.toFixed(2)}，低于 2.5，需要调整初始张力并重新校核。`;
    }
  }

  function renderGuidePanel() {
    const lesson = currentLesson();
    const body = byId('guideBody');
    const sagDock = byId('sagDock');
    const stateDock = byId('stateDock');
    positionTabsInk();

    if (lesson.mode === 'steps') {
      const phase = currentPhase();
      byId('guideTitle').textContent = `${state.phaseIdx + 1}. ${phase.title}`;
    } else {
      const item = currentExploreItem();
      byId('guideTitle').textContent = item ? item.name : lesson.title;
    }

    sagDock.hidden = !(state.lessonId === 'ch04' && state.tab === 'steps');
    stateDock.hidden = !(state.lessonId === 'ch05' && state.tab === 'steps');
    if (state.lessonId === 'ch04') updateSagReadouts();
    if (state.lessonId === 'ch05') renderStateDock();

    if (state.tab === 'why') {
      const phase = lesson.mode === 'steps' ? currentPhase() : null;
      const whyText = phase?.why || currentExploreItem()?.why || lesson.why;
      const focusRef = phase ? phase.sectionRef || '' : '';
      const secPills = (lesson.sections || [])
        .map(s => {
          const num = s.split(' ')[0];
          const isFocus = focusRef.includes(num);
          return `<span class="section-pill ${isFocus ? 'is-focus' : ''}">${s}</span>`;
        })
        .join('');

      let html = `
        <div class="section-pills">${secPills}</div>
        <section class="why-box field-lesson">
          <h3>${lesson.fieldLesson.title}</h3>
          <p>${lesson.fieldLesson.explanation}</p>
          <p>${lesson.fieldLesson.question}</p>
          <details><summary>查看推算与解释</summary><p>${lesson.fieldLesson.answer}</p></details>
        </section>
        <div class="why-box"><h3>工程原理与数学关系</h3><p>${whyText}</p></div>
      `;

      if (phase && phase.formula) {
        html += `<div class="formula-card"><code>${phase.formula}</code></div>`;
      }

      if (currentExploreItem()?.id === 'clearance-circle') {
        const reading = engine?.anchorsFor('clearance-circle')?.reading;
        if (reading) html += `<div class="formula-card">
          <code>子导线投影净距 = 圆心到塔材投影的距离 − 子导线半径</code>
          <p>${reading.centerDistance.toFixed(3)} m − ${reading.conductorRadius.toFixed(4)} m ≈ ${reading.steelGap.toFixed(2)} m。本工况要求的最小空气间隙为 ${reading.requiredGap.toFixed(2)} m。</p>
        </div>`;
      } else if (state.lessonId === 'ch04') {
        const f = SAG_MODEL.sag(state.sagX).toFixed(1);
        const g = SAG_MODEL.ground(state.sagX, state.sagTerrain).toFixed(1);
        const wire = SAG_MODEL.wire(state.sagX, state.sagUnequal);
        const w = wire.toFixed(1);
        const d = (wire - SAG_MODEL.ground(state.sagX, state.sagTerrain)).toFixed(1);
        html += `
          <div class="formula-card">
            <code>实时算例 x = ${state.sagX} m（L=200 m, H₀=30 m, w=12 N/m, H=15 000 N）</code>
            <p>弧垂 f(${state.sagX}) = ${f} m · 导线标高 = ${w} m · 地面标高 = ${g} m · 对地垂直距离 = ${d} m</p>
          </div>`;
      } else if (state.lessonId === 'ch05') {
        const s = STATE_SOLVER.solve(state.weatherPreset);
        html += `
          <div class="formula-card">
            <code>LGJ-400/35 (l=${STATE_SOLVER.l} m) · 工况：${s.label}</code>
            <p>σ³ − (${s.A.toFixed(2)})σ² − (${s.B.toFixed(1)}) = 0 → 解得 σ = ${s.sigma.toFixed(2)} MPa，f = ${s.sag.toFixed(2)} m</p>
          </div>`;
      }

      html += `<div class="why-box"><h3>思考问题</h3><p>${currentExploreItem()?.question || lesson.question}</p></div>`;
      html += `<div class="why-box"><h3>模型读法</h3><p>${lesson.modelNote}</p></div>`;
      body.innerHTML = html;
      return;
    }

    if (state.tab === 'tips') {
      const tips = lesson.mode === 'steps' ? currentPhase().tips : currentExploreItem()?.tips || lesson.tips;
      const relSources = SOURCES.filter(s => s.lessons.includes(state.lessonId));
      body.innerHTML = `
        <ul class="tips">${tips.map(t => `<li>${t}</li>`).join('')}</ul>
        <div class="source-chips">
          ${relSources
            .map(s => `<a class="source-chip" href="${s.url}" target="_blank" rel="noreferrer">${s.title} ↗</a>`)
            .join('')}
        </div>
      `;
      return;
    }

    if (lesson.mode === 'steps') {
      const phase = currentPhase();
      const rows = phase.steps
        .map((st, idx) => {
          const isDone = idx < state.stepIdx;
          const isCur = idx === state.stepIdx;
          const cls = isDone ? 'is-done' : isCur ? 'is-current' : 'is-upcoming';
          const pct = isCur ? Math.round(state.stepProgress * 100) + '%' : isDone ? '100%' : '0%';
          return `
            <button type="button" class="step ${cls}" data-step-idx="${idx}">
              <span class="step__rail">
                <span class="step__dot">${isDone ? '<svg><use href="#ico-check"/></svg>' : ''}</span>
              </span>
              <span class="step__thumb" style="--p:${pct}">
                <span class="step__thumb-inner">${window.renderThumbSvg(st.icon)}</span>
              </span>
              <span class="step__text">${idx + 1}. ${st.title}</span>
            </button>
          `;
        })
        .join('');

      body.innerHTML = `<p class="guide__desc">${phase.desc}</p><div class="steps">${rows}</div>`;
      body.querySelectorAll('.step').forEach(btn => {
        btn.addEventListener('click', () => {
          state.stepIdx = Number(btn.dataset.stepIdx);
          state.stepProgress = 0;
          state.playing = false;
          updatePlayButton();
          syncSceneToCurrentStep(false);
          renderGuidePanel();
        });
      });
    } else {
      const item = currentExploreItem();
      const picksHtml = lesson.items
        .map(it => {
          const isAct = it.id === item.id;
          const isVis = state.visitedExplore.has(it.id);
          return `
            <button type="button" class="pick ${isAct ? 'is-active' : ''} ${isVis ? 'is-visited' : ''}" data-pick-id="${it.id}">
              <span>${it.shortName}</span>
              <span class="pick__badge">${isVis ? '<svg><use href="#ico-check"/></svg>' : '?'}</span>
            </button>
          `;
        })
        .join('');

      const clearance = item.id === 'clearance-circle';
      const spatial = isSpatialGap(item.id);
      const pathControlsHtml =
        state.lessonId === 'ch01' && !clearance
          ? `
        <div class="path-toggles">
          <button type="button" class="path-btn is-force" id="toggleForcePath" aria-pressed="${state.showForcePath}">
            <i></i><span>机械受力路径</span>
          </button>
          <button type="button" class="path-btn is-current" id="toggleCurrentPath" aria-pressed="${state.showCurrentPath}">
            <i></i><span>电气导电路径</span>
          </button>
        </div>`
          : '';

      const featuresHtml = item.features
        .map(
          (f, idx) => `
          <button type="button" class="feature ${state.exploreFeatureIdx === idx ? 'is-active' : ''}" data-feat-idx="${idx}">
            <span class="feature__eye"><svg><use href="#ico-eye"/></svg></span>
            <span>
              <span class="feature__title">${f.label}</span>
              <span class="feature__detail">${f.detail}</span>
            </span>
          </button>`
        )
        .join('');

      const lookalikeHtml = item.lookalike
        ? `<button type="button" class="lookalike" id="lookalikeBtn"><span>${item.lookalike.label}</span><svg><use href="#ico-arrow"/></svg></button>`
        : '';

      body.innerHTML = `
        ${spatial ? spatialPanel(item.id) : clearance ? clearancePanel() : pathControlsHtml + '<div class="picks">' + picksHtml + '</div>'}
        ${clearance || spatial ? '' : '<span class="verdict verdict--' + item.verdict + '">' + item.verdictText + '</span>'}
        <p class="guide__desc">${item.summary}</p>
        <div class="features">${featuresHtml}</div>
        ${lookalikeHtml}
        ${clearance || spatial ? '<details class="clearance-picks"><summary>选择其他构件</summary><div class="picks">' + picksHtml + '</div></details>' : ''}
      `;

      if (spatial) body.querySelectorAll('[data-spatial-angle], [data-drum-tier], [data-jumper-local]').forEach(btn => {
        btn.addEventListener('click', () => {
          const tier = btn.hasAttribute('data-drum-tier');
          const local = btn.hasAttribute('data-jumper-local');
          if (local) state.jumperLocal = btn.dataset.jumperLocal === '1';
          else if (tier) state.drumTier = Number(btn.dataset.drumTier);
          else state.spatialAngle = Number(btn.dataset.spatialAngle);
          syncSceneToCurrentStep(false);
          renderGuidePanel();
          body.querySelector('['+(local ? 'data-jumper-local' : tier ? 'data-drum-tier' : 'data-spatial-angle')+'][aria-pressed="true"]')?.focus({preventScroll:true});
        });
      });
      if (clearance) {
        body.querySelectorAll('[data-clearance-case], [data-wind-side]').forEach(btn => {
          btn.addEventListener('click', () => {
            if (btn.dataset.clearanceCase) state.clearanceCase = btn.dataset.clearanceCase;
            if (btn.dataset.windSide) state.clearanceWindSide = Number(btn.dataset.windSide);
            syncSceneToCurrentStep(false);
            renderGuidePanel();
            body.querySelector(btn.dataset.clearanceCase ? '[data-clearance-case="' + state.clearanceCase + '"]'
              : '[data-wind-side="' + state.clearanceWindSide + '"]')?.focus({ preventScroll: true });
          });
        });
      }
      body.querySelectorAll('.pick').forEach(btn =>
        btn.addEventListener('click', () => selectExploreItem(btn.dataset.pickId))
      );
      body.querySelectorAll('.feature').forEach(btn =>
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.featIdx);
          state.exploreFeatureIdx = state.exploreFeatureIdx === idx ? -1 : idx;
          syncExploreCallout();
          renderGuidePanel();
        })
      );
      const lookBtn = byId('lookalikeBtn');
      if (lookBtn) lookBtn.addEventListener('click', () => selectExploreItem(item.lookalike.targetId));

      const fBtn = byId('toggleForcePath');
      const cBtn = byId('toggleCurrentPath');
      if (fBtn) {
        fBtn.addEventListener('click', () => {
          state.showForcePath = !state.showForcePath;
          syncSceneToCurrentStep(false);
          renderGuidePanel();
        });
      }
      if (cBtn) {
        cBtn.addEventListener('click', () => {
          state.showCurrentPath = !state.showCurrentPath;
          syncSceneToCurrentStep(false);
          renderGuidePanel();
        });
      }
    }
  }

  function isSpatialGap(id) { return id === 'drum-gap' || id === 'jumper-gap'; }
  function spatialPanel(id) {
    const drum = id === 'drum-gap';
    const reading = engine?.anchorsFor(id)?.reading;
    const buttons = (attr, options, value) => options.map(([v,label]) =>
      `<button type="button" data-${attr}="${v}" aria-pressed="${v === value}">${label}</button>`).join('');
    return `<section class="clearance-panel" aria-label="三维风偏净距">
      ${drum ? `<div class="clearance-buttons" role="group" aria-label="受检回路的层位">${buttons('drum-tier',[[2,'上层'],[1,'中层'],[0,'下层']],state.drumTier)}</div>` : `<div class="clearance-buttons" role="group" aria-label="跳线量测范围">${buttons('jumper-local',[[0,'整条下跳线'],[1,'塔前侧自由弧段']],Number(state.jumperLocal))}</div>`}
      <div class="clearance-wind"><strong>示例姿态</strong></div>
      <div class="clearance-buttons" role="group" aria-label="风偏姿态">${buttons('spatial-angle',[[0,'静风'],[20,'向塔 20°'],[-20,'向外 20°']],state.spatialAngle)}</div>
      <dl class="clearance-readings spatial-reading" aria-live="polite">
        <div><dt>所选导体对塔材的三维净距</dt><dd>${reading ? reading.gap.toFixed(2)+' m' : '—'}</dd></div>
        <div><dt>蓝点所在塔材</dt><dd>${reading?.member || '—'}</dd></div>
      </dl>
      <p>${drum ? '上挂点至线束中心取 3.50 m，联板随串摆动。两根子导线中心相距 500 mm，每根外径 33.8 mm。' : 'V 型串下端和两个引流端固定。两段自由跳线分别绕各自端点连线偏摆，保持线长。跳线按外径 32 mm 单线等效。'}</p>
      ${drum ? '' : '<p>虚线保留静风线形。选择自由弧段，橙线标出塔前侧两个支点之间的中间半段。在本例三种姿态下，整条跳线的最近点靠近固定支点，但自由弧段的局部净距会改变。</p>'}
      <p>橙点为带电外缘，蓝点为接地塔材表面。读数取自当前三维模型。摆角为教学设定，线夹、均压环及其他相位须另行校核。</p>
      ${drum ? '<a href="https://sthjj.hengyang.gov.cn/DFS/network/gsgg/i3637341/17449667909818ebyiz.pdf" target="_blank" rel="noreferrer">查工程表 8-8 · 印刷页 83 ↗</a>' : '<a href="https://patentimages.storage.googleapis.com/d3/a3/20/25c4cdc875a4a2/CN105155908A.pdf#page=9" target="_blank" rel="noreferrer">对照设计附图 2 · 实施例 1 ↗</a>'}
    </section>`;
  }

  function clearancePanel() {
    const cases = window.TOWER_CLEARANCE_CASES;
    const selected = cases[state.clearanceCase];
    const reading = engine?.anchorsFor('clearance-circle')?.reading;
    const controls = Object.entries(cases).map(([key, c]) =>
      `<button type="button" data-clearance-case="${key}" aria-pressed="${key === state.clearanceCase}">${c.label}</button>`
    ).join('');
    const direction = state.clearanceWindSide;
    const gap = Number.isFinite(reading?.steelGap) ? reading.steelGap.toFixed(2) + ' m' : '—';
    return `<section class="clearance-panel" aria-label="中相间隙圆工况">
      <div class="clearance-buttons" role="group" aria-label="电压工况">${controls}</div>
      <div class="clearance-wind"><span>示例串偏角 <strong>${selected.angle}°</strong></span>
        <div class="clearance-buttons" role="group" aria-label="正视图风偏方向">
          <button type="button" data-wind-side="1" aria-pressed="${direction === 1}">向左偏</button>
          <button type="button" data-wind-side="-1" aria-pressed="${direction === -1}">向右偏</button>
        </div>
      </div>
      <dl class="clearance-readings" aria-live="polite">
        <div><dt>规范表列最小空气间隙</dt><dd>${selected.radius.toFixed(2)} m</dd></div>
        <div><dt>所选子导线投影净距</dt><dd>${gap}</dd></div>
      </dl>
      <p>220 kV，海拔 ≤ 1000 m。摆角为课堂假定。橙圆以所选子导线的中心为圆心，半径等于规范间隙加子导线半径 13.4 mm。</p>
      <a href="https://gf.cabr-fire.com/article-61479.htm#:~:text=7.0.9" target="_blank" rel="noreferrer">GB 50545—2010 表 7.0.9-1 ↗</a>
    </section>`;
  }

  function selectExploreItem(itemId) {
    state.exploreItemId = itemId;
    state.exploreFeatureIdx = isSpatialGap(itemId) || ['overview-tower', 'clearance-circle'].includes(itemId) ? -1 : 0;
    state.visitedExplore.add(itemId);
    syncSceneToCurrentStep(false);
    renderBottomStrip();
    renderGuidePanel();
    updateStatusProgress();
  }

  function syncExploreCallout() {
    if (!engine) return;
    const item = currentExploreItem();
    if (!item) return;
    const feat = item.features[state.exploreFeatureIdx];
    if ((isSpatialGap(item.id) || ['overview-tower', 'clearance-circle'].includes(item.id)) && !feat) {
      engine.setCallout(null);
      return;
    }
    const points = engine.anchorsFor(item.id);
    const anchor = feat ? points?.features[state.exploreFeatureIdx] || feat.anchor : points?.tag || item.tagAnchor;
    engine.setCallout({ label: feat?.label || item.name, anchor });
  }

  function sagSceneState() {
    return {
      x: state.sagX, terrain: state.sagTerrain, unequal: state.sagUnequal,
      showDatum: state.sagShowDatum, showRulers: state.sagShowRulers,
      blowout: Boolean(currentStep()?.sagState?.blowout)
    };
  }

  function syncSceneToCurrentStep(immediateCam) {
    const lesson = currentLesson();
    const fixedElevation = lesson.mode === 'explore' && currentExploreItem()?.id === 'clearance-circle';
    byId('camCCW').disabled = fixedElevation;
    byId('camCW').disabled = fixedElevation;
    if (lesson.mode === 'steps') {
      const step = currentStep();
      if (!step) return;
      if (state.lessonId === 'ch04' && step.sagState && !state.quiz) {
        if (step.sagState.x !== undefined) state.sagX = step.sagState.x;
        if (step.sagState.terrain) state.sagTerrain = step.sagState.terrain;
        if (step.sagState.showDatum !== undefined) state.sagShowDatum = step.sagState.showDatum;
        if (step.sagState.showRulers !== undefined) state.sagShowRulers = step.sagState.showRulers;
        if (step.sagState.unequal !== undefined) state.sagUnequal = step.sagState.unequal;
        if (step.sagState.view) setSagView(step.sagState.view, true);
        updateSagReadouts();
      }
      if (state.lessonId === 'ch05' && step.sceneState) {
        if (step.sceneState.weather) state.weatherPreset = step.sceneState.weather;
        if (step.sceneState.showSpanBracket) state.spanBracket = step.sceneState.showSpanBracket;
      }
      if (engine) {
        if (state.lessonId === 'ch04') {
          engine.applyState(sagSceneState());
        } else {
          engine.applyState(step.sceneState || { windMode: step.windMode, stage: step.stage });
        }
        engine.setCamera(step.camera || lesson.defaultCamera, immediateCam);
        engine.setCallout(state.quiz ? null : step.callout || null);
      }
      if (state.lessonId === 'ch04' && state.sagView === '2d') drawSag2D();
    } else {
      const item = currentExploreItem();
      if (!item) return;
      if (engine) {
        const tag = engine.anchorsFor(item.id)?.tag || item.tagAnchor;
        engine.applyState({
          selectedId: item.id,
          tagAnchor: tag,
          clearanceCase: state.clearanceCase,
          windSide: state.clearanceWindSide,
          spatialAngle: state.spatialAngle,
          drumTier: state.drumTier,
          jumperLocal: state.jumperLocal,
          showForcePath: state.showForcePath,
          showCurrentPath: state.showCurrentPath
        });
        const visibleItems = state.lessonId === 'ch01'
          ? lesson.items.filter(candidate => item.id === 'overview-tower' &&
              ['shield', 'suspension', 'foundation-ground'].includes(candidate.id))
          : lesson.items;
        const measured = isSpatialGap(item.id) && engine.anchorsFor(item.id);
        engine.setTags(measured ? [
          {id:'ruler-live',name:'起点 · 带电外缘',anchor:measured.features[0]},
          {id:'ruler-steel',name:'终点 · 接地塔材',anchor:measured.features[1]}
        ] : visibleItems.map(candidate => ({
          id: candidate.id, name: candidate.shortName,
          anchor: engine.anchorsFor(candidate.id)?.tag || candidate.tagAnchor
        })));
        const camera = item.camera ? { target: measured ? measured.tag : tag, ...item.camera } : lesson.defaultCamera;
        engine.setCamera(camera, immediateCam);
        syncExploreCallout();
      }
    }
  }

  /* ---------------- Chapter 4 Sag Lab & Quiz ---------------- */
  function setSagView(nextView, skipDraw = false) {
    state.sagView = nextView === '2d' || !engine || state.quiz ? '2d' : '3d';
    const is3D = state.sagView === '3d';
    byId('webglCanvas').hidden = !is3D;
    byId('profile').toggleAttribute('hidden', is3D);
    byId('show3d').setAttribute('aria-pressed', String(is3D));
    byId('show2d').setAttribute('aria-pressed', String(!is3D));
    byId('show3d').disabled = !engine || Boolean(state.quiz);
    if (!is3D) {
      byId('callout').hidden = true;
      drawSag2D();
    } else if (engine) {
      engine.resize();
    }
    if (!skipDraw && is3D && engine) {
      engine.applyState(sagSceneState());
    }
  }

  function drawSag2D() {
    if (!profile2d) return;
    const marks = (state.quiz?.answers || []).map((at, i) => ({ x: at, label: i === 0 ? '①' : '②' }));
    profile2d.update(state.sagX, state.sagTerrain, {
      quiz: Boolean(state.quiz && state.quiz.stage !== 'done'),
      unequal: state.sagUnequal,
      showDatum: state.sagShowDatum,
      showRulers: state.sagShowRulers,
      marks
    });
  }

  function updateSagReadouts() {
    const x = state.sagX;
    const g = SAG_MODEL.ground(x, state.sagTerrain);
    const w = SAG_MODEL.wire(x, state.sagUnequal);
    const f = SAG_MODEL.sag(x);
    const slider = byId('position');
    slider.value = x;
    slider.style.setProperty('--pos', x / 2 + '%');
    byId('positionText').textContent = x + ' m';
    byId('sagValue').textContent = f.toFixed(1);
    byId('clearValue').textContent = (w - g).toFixed(1);
    byId('wireValue').textContent = w.toFixed(1) + ' m';
    byId('groundValue').textContent = g.toFixed(1) + ' m';
    byId('to50').textContent = state.sagTerrain === 'flat' ? '移到 50 m' : '移到山肩';

    document.querySelectorAll('[data-terrain]').forEach(btn => {
      btn.disabled = Boolean(state.quiz);
      btn.setAttribute('aria-pressed', String(state.sagTerrain === btn.dataset.terrain));
    });

    const quizActive = Boolean(state.quiz);
    byId('readings').hidden = Boolean(state.quiz && state.quiz.stage !== 'done');
    byId('startQuiz').hidden = quizActive;
    byId('quiz').hidden = !quizActive;
  }

  function pickSagX(nextX, fromUser = true) {
    state.sagX = Math.max(0, Math.min(200, Math.round(nextX)));
    if (fromUser && state.playing) {
      state.playing = false;
      updatePlayButton();
    }
    updateSagReadouts();
    if (engine && state.sagView === '3d') {
      engine.applyState(sagSceneState());
    }
    if (state.sagView === '2d') drawSag2D();
    if (state.tab === 'why') renderGuidePanel();
  }

  function startQuizMode() {
    state.savedSag = { x: state.sagX, terrain: state.sagTerrain, view: state.sagView, unequal: state.sagUnequal };
    state.sagUnequal = false;
    state.quiz = { stage: 'sag', answers: [] };
    state.sagTerrain = 'other';
    state.sagX = 20;
    state.playing = false;
    state.tab = 'steps';
    updatePlayButton();
    renderQuizStep();
    setSagView('2d');
    updateSagReadouts();
    renderGuidePanel();
  }

  function renderQuizStep() {
    const first = state.quiz.stage === 'sag';
    byId('quizTitle').textContent = first ? '① 哪里弧垂最大？' : '② 哪里对地距离最小？';
    byId('quizInstruction').textContent = first
      ? '山肩已经换到了右侧。沿着导线拖动，找出导线偏离挂点连线最多的位置。'
      : '第 ① 个测点已保留。再选一点，找出导线离正下方地面最近的位置。';
    byId('mark').hidden = false;
    byId('mark').textContent = first ? '记下第 ① 个测点' : '记下第 ② 个测点并核对';
    byId('feedback').textContent = '';
  }

  function markQuizPoint() {
    state.quiz.answers.push(state.sagX);
    if (state.quiz.stage === 'sag') {
      state.quiz.stage = 'clear';
      renderQuizStep();
      drawSag2D();
      return;
    }
    state.quiz.stage = 'done';
    const [a, b] = state.quiz.answers;
    const hit = Math.abs(a - 100) <= 3 && Math.abs(b - 150) <= 3;
    byId('quizTitle').textContent = hit ? '判断完全准确！' : '对照两处真值';
    byId('quizInstruction').textContent =
      '① 最大弧垂恒在档中央 100 m（4.0 m）。② 右侧山肩在 150 m 处抬高至 8.0 m，此处对地垂直距离最小（19.0 m）。';
    byId('feedback').textContent = `你的标记：① ${a} m 处弧垂 ${SAG_MODEL.sag(a).toFixed(1)} m；② ${b} m 处对地 ${(
      SAG_MODEL.wire(b) - SAG_MODEL.ground(b, state.sagTerrain)
    ).toFixed(1)} m。`;
    byId('mark').hidden = true;
    updateSagReadouts();
    drawSag2D();
  }

  function exitQuizMode() {
    const prev = state.savedSag || { x: 100, terrain: 'ridge', view: '3d' };
    state.quiz = null;
    state.savedSag = null;
    state.sagX = prev.x;
    state.sagTerrain = prev.terrain;
    state.sagUnequal = Boolean(prev.unequal);
    setSagView(prev.view);
    updateSagReadouts();
    syncSceneToCurrentStep(false);
  }

  /* ---------------- Step Playback Loop ---------------- */
  function updatePlayButton() {
    const use = byId('playIcon').querySelector('use');
    use.setAttribute('href', state.playing ? '#ico-pause' : '#ico-play');
  }

  function advanceStep(delta) {
    const lesson = currentLesson();
    if (lesson.mode === 'explore') {
      const idx = lesson.items.findIndex(it => it.id === state.exploreItemId);
      const next = Math.max(0, Math.min(lesson.items.length - 1, idx + delta));
      selectExploreItem(lesson.items[next].id);
      return;
    }

    const phase = currentPhase();
    let pIdx = state.phaseIdx;
    let sIdx = state.stepIdx + delta;

    if (sIdx >= phase.steps.length) {
      if (pIdx < lesson.phases.length - 1) {
        pIdx++;
        sIdx = 0;
      } else {
        pIdx = 0;
        sIdx = 0;
      }
    } else if (sIdx < 0) {
      if (pIdx > 0) {
        pIdx--;
        sIdx = lesson.phases[pIdx].steps.length - 1;
      } else {
        sIdx = 0;
      }
    }

    const phaseChanged = pIdx !== state.phaseIdx;
    state.phaseIdx = pIdx;
    state.stepIdx = sIdx;
    state.stepProgress = 0;
    syncSceneToCurrentStep(false);
    if (phaseChanged) {
      renderBottomStrip();
      updateStatusProgress();
    }
    renderGuidePanel();
  }

  function playbackLoop(now) {
    requestAnimationFrame(playbackLoop);
    const dt = Math.min((now - lastTick) / 1000, 0.1);
    lastTick = now;

    const lesson = currentLesson();
    if (lesson.mode !== 'steps' || !state.playing || state.quiz) return;
    const step = currentStep();
    if (!step) return;

    const durSec = (step.duration || 3600) / 1000 / SPEEDS[state.speedIdx];
    state.stepProgress += dt / durSec;

    const curThumb = byId('guideBody').querySelector('.step.is-current .step__thumb');
    if (curThumb) {
      curThumb.style.setProperty('--p', Math.min(100, state.stepProgress * 100).toFixed(1) + '%');
    }

    if (state.stepProgress >= 1) advanceStep(1);
  }

  /* ---------------- Modals (All 12 Chapters & Full Syllabus + Sources) ---------------- */
  function renderLessonsModal() {
    const chips = byId('lessonsChips');
    const grid = byId('lessonsGrid');

    chips.innerHTML = CURRICULUM.topics
      .map(
        t =>
          `<button type="button" class="chip ${state.lessonTopicFilter === t.id ? 'is-active' : ''}" data-topic="${t.id}">${t.label} ${t.count}</button>`
      )
      .join('');
    chips.querySelectorAll('.chip').forEach(btn =>
      btn.addEventListener('click', () => {
        state.lessonTopicFilter = btn.dataset.topic;
        renderLessonsModal();
      })
    );

    const list = CURRICULUM.order
      .map(id => CURRICULUM.lessons[id])
      .filter(ls => state.lessonTopicFilter === 'all' || ls.topic === state.lessonTopicFilter);

    grid.innerHTML = list
      .map(
        ls => `
        <button type="button" class="lcard ${ls.id === state.lessonId ? 'is-current' : ''}" data-open-lesson="${ls.id}">
          <div class="lcard__cover" style="--topic-bg:${ls.topicBg}">
            <span class="lcard__mode">${ls.modeLabel}</span>
            <span class="lcard__order">第 ${ls.order} 章</span>
            ${window.renderCoverSvg(ls.id)}
          </div>
          <div class="lcard__body">
            <h3 class="lcard__title">${ls.title}</h3>
            <p class="lcard__question">${ls.question}</p>
            <span class="lcard__sections">${ls.sections ? ls.sections.length + ' 节 · ' + ls.badge : ls.badge}</span>
          </div>
        </button>`
      )
      .join('');

    grid.querySelectorAll('.lcard').forEach(btn =>
      btn.addEventListener('click', () => {
        byId('lessonsModal').close();
        loadLesson(btn.dataset.openLesson);
      })
    );
  }

  function renderSourcesModal() {
    byId('courseMetaBox').innerHTML = `
      <strong>${COURSE_META.university}《${COURSE_META.title}》</strong>（授课教师：${COURSE_META.instructors}）· 共 ${COURSE_META.chaptersCount} 章 ${COURSE_META.sectionsCount} 节。
      <a href="${COURSE_META.url}" target="_blank" rel="noreferrer">打开智慧高教平台原课 ↗</a>
    `;

    const sylBox = byId('syllabusOverview');
    sylBox.innerHTML = CURRICULUM.order
      .map(id => {
        const ls = CURRICULUM.lessons[id];
        return `
          <button type="button" class="syl-card" data-jump-lesson="${id}">
            <span class="syl-card__head">第 ${ls.order} 章 · ${ls.title}</span>
            <span class="syl-card__list">${(ls.sections || []).join(' · ')}</span>
          </button>`;
      })
      .join('');
    sylBox.querySelectorAll('.syl-card').forEach(btn =>
      btn.addEventListener('click', () => {
        byId('sourcesModal').close();
        loadLesson(btn.dataset.jumpLesson);
      })
    );

    const chips = byId('sourcesChips');
    const listEl = byId('sourcesList');
    const groups = [
      { id: 'all', label: '全部资料' },
      { id: 'tower', label: '工程塔型图' },
      { id: 'standard', label: '标准与系统课程' },
      { id: 'sgcc', label: '国家电网及公开教程' },
      { id: 'csg', label: '南方电网与工程案例' }
    ];

    chips.innerHTML = groups
      .map(
        g =>
          `<button type="button" class="chip ${state.sourceGroupFilter === g.id ? 'is-active' : ''}" data-sgroup="${g.id}">${g.label}</button>`
      )
      .join('');
    chips.querySelectorAll('.chip').forEach(btn =>
      btn.addEventListener('click', () => {
        state.sourceGroupFilter = btn.dataset.sgroup;
        renderSourcesModal();
      })
    );

    const items = SOURCES.filter(s => state.sourceGroupFilter === 'all' || s.group === state.sourceGroupFilter);
    listEl.innerHTML = items
      .map(
        s => `
        <article class="scard">
          <span class="scard__org">${s.org}</span>
          <h3 class="scard__title">${s.title}</h3>
          <p class="scard__note">${s.note}</p>
          <a class="scard__link" href="${s.url}" target="_blank" rel="noreferrer">打开公开出处 ↗</a>
        </article>`
      )
      .join('');
  }

  /* ---------------- Event Wiring & Boot ---------------- */
  function bindEvents() {
    byId('chapterNav').innerHTML = CURRICULUM.order.map(id => {
      const {order, title, shortTitle} = CURRICULUM.lessons[id];
      const label = `第 ${order} 章 · ${title}`;
      return `<a class="sidebar__item" href="?lesson=${id}" data-lesson="${id}" title="${label}" aria-label="${label}">
        <span class="sidebar__number" aria-hidden="true">${String(order).padStart(2, '0')}</span>
        <span class="sidebar__label">${shortTitle}</span></a>`;
    }).join('');
    byId('sidebarToggle').addEventListener('click', () => {
      const sb = byId('sidebar');
      const open = sb.classList.toggle('is-open');
      byId('sidebarToggle').setAttribute('aria-expanded', String(open));
    });

    document.querySelectorAll('.sidebar__item[data-lesson]').forEach(el => {
      el.addEventListener('click', e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        loadLesson(el.dataset.lesson);
      });
    });

    const openLessons = () => {
      state.lessonTopicFilter = 'all';
      renderLessonsModal();
      byId('lessonsModal').showModal();
    };
    const openSources = () => {
      renderSourcesModal();
      byId('sourcesModal').showModal();
    };

    byId('openLessonsSidebar').addEventListener('click', openLessons);
    byId('statusCourseBtn').addEventListener('click', openLessons);
    byId('lessonSwitchBtn').addEventListener('click', openLessons);
    byId('mobileLessonsBtn').addEventListener('click', openLessons);
    byId('closeLessonsModal').addEventListener('click', () => byId('lessonsModal').close());

    byId('openSourcesSidebar').addEventListener('click', openSources);
    byId('openSourcesBtn').addEventListener('click', openSources);
    byId('closeSourcesModal').addEventListener('click', () => byId('sourcesModal').close());

    [byId('lessonsModal'), byId('sourcesModal')].forEach(dlg => {
      dlg.addEventListener('click', e => {
        if (e.target === dlg) dlg.close();
      });
    });

    byId('guideTabs').querySelectorAll('.tabs__tab').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tab = btn.dataset.tab;
        renderGuidePanel();
      });
    });

    byId('guideExpand').addEventListener('click', () => {
      state.guideCollapsed = !state.guideCollapsed;
      byId('guidePanel').classList.toggle('is-collapsed', state.guideCollapsed);
      byId('expandIcon').querySelector('use').setAttribute('href', state.guideCollapsed ? '#ico-collapse' : '#ico-expand');
      updateLayoutMode();
    });

    byId('nextChapterBtn').addEventListener('click', e => {
      const nextId = e.currentTarget.dataset.nextId;
      if (nextId) loadLesson(nextId);
    });

    byId('camCCW').addEventListener('click', () => engine && engine.rotateStep(-30));
    byId('camCW').addEventListener('click', () => engine && engine.rotateStep(30));
    byId('camReset').addEventListener('click', () => engine && engine.resetCamera());

    byId('btnPlay').addEventListener('click', () => {
      state.playing = !state.playing;
      updatePlayButton();
    });
    byId('btnRestart').addEventListener('click', () => {
      state.phaseIdx = 0;
      state.stepIdx = 0;
      state.stepProgress = 0;
      state.playing = true;
      updatePlayButton();
      syncSceneToCurrentStep(false);
      renderBottomStrip();
      renderGuidePanel();
      updateStatusProgress();
    });
    byId('btnSpeed').addEventListener('click', () => {
      state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
      byId('btnSpeed').textContent = SPEEDS[state.speedIdx] + '×';
    });

    byId('btnPrev').addEventListener('click', () => {
      state.playing = false;
      updatePlayButton();
      advanceStep(-1);
    });
    byId('btnNext').addEventListener('click', () => {
      state.playing = false;
      updatePlayButton();
      advanceStep(1);
    });

    byId('show3d').addEventListener('click', () => setSagView('3d'));
    byId('show2d').addEventListener('click', () => setSagView('2d'));
    byId('position').addEventListener('input', e => pickSagX(Number(e.target.value), true));
    byId('to50').addEventListener('click', () => pickSagX(50, true));
    byId('to100').addEventListener('click', () => pickSagX(100, true));
    document.querySelectorAll('[data-terrain]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.sagTerrain = btn.dataset.terrain;
        state.playing = false;
        updatePlayButton();
        updateSagReadouts();
        if (engine && state.sagView === '3d') {
          engine.applyState(sagSceneState());
        }
        if (state.sagView === '2d') drawSag2D();
      });
    });
    byId('startQuiz').addEventListener('click', startQuizMode);
    byId('mark').addEventListener('click', markQuizPoint);
    byId('exitQuiz').addEventListener('click', exitQuizMode);

    window.addEventListener('keydown', e => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (byId('lessonsModal').open || byId('sourcesModal').open) return;
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        state.playing = false;
        updatePlayButton();
        advanceStep(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        state.playing = false;
        updatePlayButton();
        advanceStep(-1);
      } else if (e.code === 'Space' && currentLesson().mode === 'steps') {
        e.preventDefault();
        state.playing = !state.playing;
        updatePlayButton();
      } else if (e.code === 'KeyR') {
        engine && engine.resetCamera();
      }
    });

    window.addEventListener('popstate', () => {
      const param = new URLSearchParams(window.location.search).get('lesson');
      loadLesson(param || 'ch01', false);
    });

    window.addEventListener('resize', updateLayoutMode);
  }

  function boot() {
    profile2d = window.createProfile(byId('profile'), SAG_MODEL, x => pickSagX(x, true));

    try {
      engine = window.createStageEngine(byId('webglCanvas'), {
        onSagPick: x => pickSagX(x, true),
        onHeadingChange: deg => {
          byId('compassDial').style.setProperty('--heading', (-deg).toFixed(1) + 'deg');
        },
        onProject: handleProject
      });
    } catch {
      engine = null;
      showNotice('当前浏览器未启用三维 WebGL 渲染；第 4 章仍可通过「纵断面」完成全部测量与自测。');
    }

    bindEvents();
    const initial = new URLSearchParams(window.location.search).get('lesson') || 'ch01';
    loadLesson(initial, false);
    if (!engine && state.lessonId === 'ch04') setSagView('2d');
    requestAnimationFrame(playbackLoop);
  }

  boot();
})();
