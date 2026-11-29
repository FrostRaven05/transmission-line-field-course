/* Longitudinal survey drawing. All dimensions are driven by the lesson model. */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const LEFT = 107;
  const RIGHT = 713;
  const GROUND_ZERO = 326;
  const SCALE_Y = 6.7;
  const X_AXIS = 363;
  const px = x => LEFT + (RIGHT - LEFT) * x / 200;
  const py = z => GROUND_ZERO - SCALE_Y * z;
  const number = n => n.toFixed(1);

  function element(tag, attributes = {}, text) {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text != null) node.textContent = text;
    return node;
  }

  function profilePath(fn, from = 0, to = 200) {
    let commands = '';
    for (let x = from; x <= to; x += 1) {
      commands += (x === from ? 'M' : 'L') + px(x).toFixed(2) + ' ' + py(fn(x)).toFixed(2);
    }
    return commands;
  }

  // Longitudinal section through the measured side phase. Each station marks its projected attachment.
  function makeTowerStation(x, base, wireHeight, name) {
    const group = element('g', {transform: 'translate(' + px(x) + ',0)'});
    const top = py(wireHeight + 4);
    const wire = py(wireHeight);
    const bottom = py(base);
    group.append(
      element('path', {d: 'M0 ' + top + 'V' + bottom, stroke: '#6b786b', 'stroke-dasharray': '3 4'}),
      element('path', {d: 'M-7 ' + top + 'h14 M-6 ' + bottom + 'h12', stroke: '#46574c', 'stroke-width': 2}),
      element('path', {d: 'M0 ' + top + 'V' + wire, stroke: '#42736a', 'stroke-width': 2}),
      element('text', {x: 0, y: Math.max(20, top - 9), 'text-anchor': 'middle', class: 'pf-mono pf-station'}, name)
    );
    for (let y = top + 4; y < wire - 1; y += 4) {
      group.append(element('path', {d: 'M-3 ' + y + 'h6', stroke: '#42736a', 'stroke-width': 1.2}));
    }
    return group;
  }

  function addGrid(group) {
    for (let x = 0; x <= 200; x += 5) {
      const major = x % 25 === 0;
      group.append(element('line', {x1:px(x),x2:px(x),y1:41,y2:X_AXIS,
        class:!major && x % 10 ? 'pf-fine-grid' : '',
        stroke:major?'#d9d1bb':'#e8e1cd','stroke-width':major ? 0.9 : 0.65}));
      if (major) {
        group.append(element('path', {d:'M' + px(x) + ' ' + X_AXIS + 'v5', stroke:'#928e75'}));
        group.append(element('text', {x:px(x),y:X_AXIS+19,'text-anchor':'middle',
          class:'pf-mono pf-tick' + (x % 50 ? ' pf-intermediate' : '')},x));
      }
    }
    for (let z = -5; z <= 40; z += 2.5) {
      const major = z % 10 === 0;
      group.append(element('line', {x1:47,x2:773,y1:py(z),y2:py(z),
        class:z % 5 ? 'pf-fine-grid' : '',
        stroke:major?'#d2c9b2':'#e8e0cc','stroke-width':major?1:.7}));
      if (major) group.append(element('text',{x:37,y:py(z)+4,'text-anchor':'end',class:'pf-mono pf-tick'},z));
    }
    group.append(element('text',{x:17,y:24,class:'pf-caption'},'标高 / m'));
    group.append(element('text',{x:412,y:24,'text-anchor':'middle',class:'pf-caption'},'边相纵断面 · 竖虚线标示塔位'));
    group.append(element('line',{x1:48,x2:773,y1:X_AXIS,y2:X_AXIS,stroke:'#9b9780'}));
    group.append(element('text',{x:802,y:X_AXIS+19,'text-anchor':'end',class:'pf-caption'},'里程 / m'));
  }

  function createLabel(parent, color) {
    const group = element('g');
    const rect = element('rect', {x:0,y:-11,height:23,rx:3,fill:'#fffbec',
      stroke:color,'stroke-opacity':.45,'stroke-width':.8});
    const label = element('text',{x:7,y:4.4,fill:color,class:'pf-reading'});
    group.append(rect,label);
    parent.append(group);
    return function (x,y,content,width,side,compact) {
      group.setAttribute('transform','translate(' + (side === 'left' ? x-width : x) + ',' + y + ')');
      rect.setAttribute('width',width);
      rect.setAttribute('height',compact ? 38 : 23);
      rect.setAttribute('y',compact ? -19 : -11);
      label.setAttribute('y',compact ? 8 : 4.4);
      label.textContent = content;
    };
  }

  window.createProfile = function (svg, model, onPick) {
    svg.setAttribute('viewBox', '0 0 820 420');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('aria-label', '架空输电线路纵断面，可拖动测量位置');
    svg.style.touchAction = 'none';
    svg.style.backgroundColor = 'transparent';
    svg.style.cursor = 'crosshair';
    svg.style.userSelect = 'none';
    const salt = 'pf' + String(Math.random()).slice(2, 10);
    svg.innerHTML = `<style>
      .pf-caption,.pf-reading {font-family:system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
      .pf-caption,.pf-tick {font-size:12px;fill:#6f6961}
      .pf-mono {font-family:ui-monospace,Consolas,monospace}
      .pf-station {font-size:11.5px;font-weight:700;fill:#2c4a37;letter-spacing:1px}
      .pf-reading {font-size:12px;font-weight:700}
      .pf-chainage {font-size:12px;font-weight:700;fill:#fff}
      .pf-narrow .pf-reading {font-size:23px}
      .pf-narrow .pf-tick,.pf-narrow .pf-caption {font-size:19px}
      .pf-narrow .pf-station {font-size:19px}
      .pf-narrow .pf-chainage {font-size:16px}
      .pf-narrow .pf-intermediate,.pf-narrow .pf-fine-grid {display:none}
      .pf-narrow .pf-ruler {stroke-width:3.4}
    </style>` +
      '<defs><pattern id="' + salt + '-soil" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M-2 4L4 -2 M0 12L12 0M8 12L12 8" stroke="#9ea389" stroke-opacity=".42" stroke-width=".75"/></pattern></defs>' +
      '<rect x="6" y="6" width="808" height="408" rx="10" fill="#f7f1e3" fill-opacity="0.96" stroke="#ddd3c0" stroke-width="1.5"/>';
    const grid = element('g');
    addGrid(grid);
    const land = element('g');
    const towers = element('g');
    const baseLine = element('path', {
      fill: 'none',
      stroke: '#b7a178', 'stroke-dasharray': '5 5', 'stroke-width': 1.45
    });
    const span = element('path', { fill: 'none', stroke: '#2c4a37', 'stroke-width': 2.6 });
    const anchors = element('g');
    for (const x of [0, model.L]) anchors.append(element('circle', { cx: px(x), r: 3, fill: '#2c4a37' }));
    const rulers = element('g');
    const sage = '#215d3f', ochre = '#e8692b';
    const meter = element('g');
    const sagBar = element('path', {class:'pf-ruler',fill:'none',stroke:ochre,'stroke-width':2.3});
    const clearanceBar = element('path',{class:'pf-ruler',fill:'none',stroke:sage,'stroke-width':2.3});
    meter.append(sagBar,clearanceBar);
    const upperLabel = createLabel(meter,ochre);
    const lowerLabel = createLabel(meter,sage);
    const guide = element('path',{fill:'none',stroke:'#778264','stroke-width':1,'stroke-dasharray':'2 4'});
    const heightTip = element('circle',{r:3.6,fill:'#fff9eb',stroke:sage,'stroke-width':1.6});
    meter.append(heightTip);
    const handle = element('g');
    handle.append(element('circle',{r:12,fill:'#fff9eb','fill-opacity':.8,stroke:sage,'stroke-opacity':.3}),
      element('circle',{r:6,fill:'#fff',stroke:sage,'stroke-width':2.5}),
      element('circle',{r:2,fill:sage}));
    const chainage = element('g');
    chainage.append(element('rect', { x: -33, y: -11, width: 66, height: 22, rx: 4, fill: '#2c4a37' }));
    const chainageText = element('text', { x: 0, y: 4, 'text-anchor': 'middle', class: 'pf-chainage pf-mono' });
    chainage.append(chainageText);
    const savedMarks = element('g',{'pointer-events':'none'});
    rulers.append(guide,meter,savedMarks,handle,chainage);
    svg.append(grid,land,towers,baseLine,span,anchors,rulers);
    let activeTerrain, activeUnequal;

    function drawTerrain(terrain) {
      const ground = x=>model.ground(x,terrain);
      const inner = profilePath(ground);
      const surface = 'M48 ' + py(ground(0)) + ' L' + inner.slice(1) + ' L773 ' + py(ground(200));
      const fillPath = surface + 'V' + (X_AXIS-1) + 'H48Z';
      land.replaceChildren(
        element('path',{d:fillPath,fill:'#dbddc1'}),
        element('path',{d:fillPath,fill:'url(#'+salt+'-soil)'}),
        element('path',{d:surface,fill:'none',stroke:'#808560','stroke-width':1.9})
      );
    }

    let lastMarks = '';
    function updateMarks(marks, compact) {
      const key = JSON.stringify([marks,compact,activeUnequal]);
      if (key === lastMarks) return;
      lastMarks = key;
      savedMarks.replaceChildren();
      const fontSize = compact ? 21 : 13;
      const height = compact ? 32 : 22;
      marks.forEach((mark,i)=>{
        if (!Number.isFinite(mark.x)) return;
        const x = px(mark.x), y = py(model.wire(mark.x,activeUnequal));
        const color = i === 0 ? '#e8692b' : '#215d3f';
        const caption = mark.label || String(i + 1);
        const width = Math.max(height, caption.length * fontSize + 12);
        const crowded = marks.slice(0,i).some(prev=>Math.abs(px(prev.x)-x)<width+18);
        const flagY = y - 58 - (crowded ? height + 9 : 0);
        const flagX = x > 500 ? x-width : x;
        const group = element('g',{'aria-label':caption+'，'+mark.x+' 米'});
        group.append(element('path',{d:'M'+x+' '+y+'V'+flagY,fill:'none',stroke:color,'stroke-width':1.6}),
          element('circle',{cx:x,cy:y,r:compact?5:4,fill:'#fff',stroke:color,'stroke-width':1.8}),
          element('rect',{x:flagX,y:flagY-height,width:width,height:height,rx:3,fill:color}),
          element('text',{x:flagX+width/2,y:flagY-height/2+fontSize*.35,fill:'#fff',
            'text-anchor':'middle','font-weight':650,'font-size':fontSize,'font-family':'system-ui, sans-serif'},caption));
        savedMarks.append(group);
      });
    }

    let pointer = null;
    function selectFromPointer(event) {
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = svg.createSVGPoint();
      point.x = event.clientX; point.y = event.clientY;
      const localX = point.matrixTransform(matrix.inverse()).x;
      onPick(Math.round(Math.max(0,Math.min(200,(localX-LEFT)*200/(RIGHT-LEFT)))));
    }
    svg.addEventListener('pointerdown',event=>{
      if (event.button !== 0 || pointer !== null) return;
      event.preventDefault();
      pointer = event.pointerId;
      svg.setPointerCapture(pointer);
      svg.style.cursor='grabbing';
      selectFromPointer(event);
    });
    svg.addEventListener('pointermove',event=>{if(event.pointerId === pointer) selectFromPointer(event);});
    function release(event) {
      if(event.pointerId !== pointer) return;
      pointer=null;
      svg.style.cursor='crosshair';
    }
    svg.addEventListener('pointerup',release);
    svg.addEventListener('pointercancel',release);
    svg.addEventListener('lostpointercapture',release);

    return {
      update(x,terrain,options = {}) {
        const unequal = Boolean(options.unequal);
        if (activeTerrain !== terrain || unequal !== activeUnequal) {
          const stations = [0, model.L];
          towers.replaceChildren(...stations.map((s,i) => {
            const y = model.chord(s, unequal);
            anchors.children[i].setAttribute('cy', py(y));
            return makeTowerStation(s, model.ground(s,terrain), y, i === 0 ? 'A 塔' : 'B 塔');
          }));
          span.setAttribute('d', profilePath(s => model.wire(s, unequal)));
          baseLine.setAttribute('d', 'M' + LEFT + ' ' + py(model.chord(0, unequal)) + 'L' + RIGHT + ' ' + py(model.chord(model.L, unequal)));
          activeUnequal = unequal;
        }
        if (activeTerrain !== terrain) {
          drawTerrain(terrain);
          activeTerrain=terrain;
        }
        const at = px(x), bottom = py(model.ground(x,terrain)), wire = py(model.wire(x,unequal)), top = py(model.chord(x,unequal));
        const isQuiz = Boolean(options.quiz);
        meter.setAttribute('visibility',isQuiz || options.showRulers === false ? 'hidden':'visible');
        baseLine.setAttribute('visibility',options.showDatum === false && !isQuiz ? 'hidden':'visible');
        guide.setAttribute('d','M'+at+' '+wire+'V'+X_AXIS);
        sagBar.setAttribute('d','M'+(at-5)+' '+top+'h10 M'+at+' '+top+'V'+wire);
        clearanceBar.setAttribute('d','M'+at+' '+wire+'V'+bottom+' M'+(at-6)+' '+bottom+'h12');
        handle.setAttribute('transform','translate('+at+','+wire+')');
        heightTip.setAttribute('cx',at);
        heightTip.setAttribute('cy',bottom);
        const labelRight=x<=150;
        const labelX=at+(labelRight?13:-13), side=labelRight?'right':'left';
        const f=model.sag(x), distance=model.wire(x,unequal)-model.ground(x,terrain);
        const compact = svg.clientWidth > 0 && svg.clientWidth < 520;
        svg.classList.toggle('pf-narrow',compact);
        updateMarks(options.marks || [],compact);
        upperLabel(labelX,Math.min((top+wire)/2,wire-12),'弧垂 '+number(f)+' m',compact?150:93,side,compact);
        lowerLabel(labelX,(wire+bottom)/2,'对地 '+number(distance)+' m',compact?165:99,side,compact);
        chainage.setAttribute('transform','translate('+at+',403)');
        chainageText.textContent=Math.round(x)+' m';
      }
    };
  };
})();
