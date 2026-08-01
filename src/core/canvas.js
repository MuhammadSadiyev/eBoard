export class BoardCanvas {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
    
    // Tools UI
    this.btnSelect = document.getElementById('btn-select');
    this.btnPen = document.getElementById('btn-pen');
    this.btnEraser = document.getElementById('btn-eraser');
    this.btnRect = document.getElementById('btn-rect');
    this.btnCircle = document.getElementById('btn-circle');
    this.colorPicker = document.getElementById('color-picker');
    this.sizePicker = document.getElementById('size-picker');
    this.btnUndo = document.getElementById('btn-undo');
    this.btnClear = document.getElementById('btn-clear');
    this.imageUpload = document.getElementById('image-upload');

    // Vector State
    this.elements = [];
    this.history = []; // Array of elements arrays for undo
    this.currentElement = null;
    
    // Selection State
    this.selectedElements = [];
    this.transformAction = null; // 'translate', 'scale-tl', 'scale-tr', 'scale-bl', 'scale-br'
    this.transformOrigin = { x: 0, y: 0 };
    this.originalSelectionBox = null;
    this.originalElementsState = null;
    this.isMarqueeSelecting = false;
    this.marqueeStart = { x: 0, y: 0 };
    this.marqueeCurrent = { x: 0, y: 0 };
    
    // Camera / Viewport
    this.camera = { x: 0, y: 0, zoom: 1 };
    
    // Interaction State
    this.activePointers = new Map();
    this.initialPinchDistance = 0;
    this.initialZoom = 1;
    this.isPanning = false;
    this.isDrawing = false;
    this.isSpacePressed = false;
    this.currentTool = 'pen'; // 'select', 'pen', 'eraser', 'rect', 'circle'
    
    // Screen coords for pan/draw
    this.startX = 0;
    this.startY = 0;
    
    // Image Cache
    this.imageCache = {};
    
    // Render loop
    this.needsRender = true;
    
    this.init();
  }

  init() {
    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());
    
    this.bindEvents();
    this.bindTools();
    this.updateCursor();
    
    this.saveState(); // Initial empty state
    this.renderLoop();
  }

  resizeCanvas() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
    this.needsRender = true;
  }

  // --- Rendering ---
  renderLoop() {
    if (this.needsRender) {
      this.render();
      this.needsRender = false;
    }
    requestAnimationFrame(() => this.renderLoop());
  }

  render() {
    // 1. Clear with background
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    
    this.ctx.save();
    
    // 2. Apply Camera Transform
    this.ctx.translate(this.camera.x, this.camera.y);
    this.ctx.scale(this.camera.zoom, this.camera.zoom);
    
    // 3. Draw Elements
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    
    const elementsToDraw = [...this.elements];
    if (this.currentElement) elementsToDraw.push(this.currentElement);

    for (const el of elementsToDraw) {
      if (el.type === 'path' || el.type === 'eraser') {
        if (el.points.length === 0) continue;
        this.ctx.beginPath();
        this.ctx.lineWidth = el.size;
        this.ctx.strokeStyle = el.color;
        
        this.ctx.moveTo(el.points[0].x, el.points[0].y);
        if (el.points.length < 3) {
          for (let i = 1; i < el.points.length; i++) {
            this.ctx.lineTo(el.points[i].x, el.points[i].y);
          }
        } else {
          for (let i = 1; i < el.points.length - 1; i++) {
            const p1 = el.points[i];
            const p2 = el.points[i + 1];
            const midPoint = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
            this.ctx.quadraticCurveTo(p1.x, p1.y, midPoint.x, midPoint.y);
          }
          const lastPoint = el.points[el.points.length - 1];
          this.ctx.lineTo(lastPoint.x, lastPoint.y);
        }
        this.ctx.stroke();
      } 
      else if (el.type === 'rect') {
        this.ctx.beginPath();
        this.ctx.lineWidth = el.size;
        this.ctx.strokeStyle = el.color;
        this.ctx.rect(el.x, el.y, el.w, el.h);
        this.ctx.stroke();
      }
      else if (el.type === 'circle') {
        this.ctx.beginPath();
        this.ctx.lineWidth = el.size;
        this.ctx.strokeStyle = el.color;
        this.ctx.arc(el.x, el.y, el.r, 0, 2 * Math.PI);
        this.ctx.stroke();
      }
      else if (el.type === 'image') {
        const img = this.imageCache[el.src];
        if (img) {
          this.ctx.drawImage(img, el.x, el.y, el.w, el.h);
        }
      }
    }
    
    // 4. Draw Selection Bounding Box
    if (this.currentTool === 'select' && this.selectedElements.length > 0) {
      const box = this.computeBoundingBox(this.selectedElements);
      if (box) {
        this.ctx.strokeStyle = '#2563eb';
        this.ctx.lineWidth = 2 / this.camera.zoom;
        this.ctx.strokeRect(box.x, box.y, box.w, box.h);
        
        // Handles
        const hs = 10 / this.camera.zoom;
        this.ctx.fillStyle = '#ffffff';
        const handles = [
          [box.x, box.y], [box.x + box.w, box.y],
          [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]
        ];
        for (const [hx, hy] of handles) {
          this.ctx.fillRect(hx - hs/2, hy - hs/2, hs, hs);
          this.ctx.strokeRect(hx - hs/2, hy - hs/2, hs, hs);
        }
      }
    }
    
    // 5. Draw Marquee Box
    if (this.isMarqueeSelecting) {
      const mx = Math.min(this.marqueeStart.x, this.marqueeCurrent.x);
      const my = Math.min(this.marqueeStart.y, this.marqueeCurrent.y);
      const mw = Math.abs(this.marqueeStart.x - this.marqueeCurrent.x);
      const mh = Math.abs(this.marqueeStart.y - this.marqueeCurrent.y);
      
      this.ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
      this.ctx.strokeStyle = '#2563eb';
      this.ctx.lineWidth = 1 / this.camera.zoom;
      this.ctx.fillRect(mx, my, mw, mh);
      this.ctx.strokeRect(mx, my, mw, mh);
    }
    
    this.ctx.restore();
  }

  // --- Math & Bounding Box ---
  computeBoundingBox(elements) {
    if (!elements || elements.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let hasValidPoints = false;
    
    for (const el of elements) {
      if (el.type === 'path' || el.type === 'eraser') {
        for (const p of el.points) {
          minX = Math.min(minX, p.x - el.size/2);
          minY = Math.min(minY, p.y - el.size/2);
          maxX = Math.max(maxX, p.x + el.size/2);
          maxY = Math.max(maxY, p.y + el.size/2);
          hasValidPoints = true;
        }
      } else if (el.type === 'rect' || el.type === 'image') {
        const x = Math.min(el.x, el.x + el.w);
        const y = Math.min(el.y, el.y + el.h);
        const w = Math.abs(el.w);
        const h = Math.abs(el.h);
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + w);
        maxY = Math.max(maxY, y + h);
        hasValidPoints = true;
      } else if (el.type === 'circle') {
        minX = Math.min(minX, el.x - el.r);
        minY = Math.min(minY, el.y - el.r);
        maxX = Math.max(maxX, el.x + el.r);
        maxY = Math.max(maxY, el.y + el.r);
        hasValidPoints = true;
      }
    }
    if (!hasValidPoints) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  getHitElement(x, y) {
    for (let i = this.elements.length - 1; i >= 0; i--) {
      const el = this.elements[i];
      if (el.type === 'path' || el.type === 'eraser') {
        const threshold = Math.max(el.size, 10) / this.camera.zoom;
        for (const p of el.points) {
          if (Math.hypot(p.x - x, p.y - y) <= threshold) return el;
        }
      } else if (el.type === 'rect' || el.type === 'image') {
        const ex = Math.min(el.x, el.x + el.w);
        const ey = Math.min(el.y, el.y + el.h);
        const ew = Math.abs(el.w);
        const eh = Math.abs(el.h);
        if (x >= ex && x <= ex + ew && y >= ey && y <= ey + eh) return el;
      } else if (el.type === 'circle') {
        if (Math.hypot(el.x - x, el.y - y) <= el.r) return el;
      }
    }
    return null;
  }

  getHitHandle(x, y, box) {
    if (!box) return null;
    const s = 15 / this.camera.zoom;
    const handles = {
      'scale-tl': { x: box.x, y: box.y },
      'scale-tr': { x: box.x + box.w, y: box.y },
      'scale-bl': { x: box.x, y: box.y + box.h },
      'scale-br': { x: box.x + box.w, y: box.y + box.h }
    };
    for (const [key, pos] of Object.entries(handles)) {
      if (Math.abs(x - pos.x) <= s && Math.abs(y - pos.y) <= s) return key;
    }
    if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
      return 'translate';
    }
    return null;
  }

  // --- History (Undo) ---
  saveState() {
    this.history.push(JSON.parse(JSON.stringify(this.elements)));
    if (this.history.length > 30) this.history.shift();
  }

  undo() {
    if (this.history.length > 1) {
      this.history.pop();
      this.elements = JSON.parse(JSON.stringify(this.history[this.history.length - 1]));
      this.preloadImages(this.elements);
      this.selectedElements = []; // Clear selection to prevent stale references
      this.needsRender = true;
    } else if (this.history.length === 1) {
      this.elements = [];
      this.selectedElements = [];
      this.needsRender = true;
    }
  }

  clear() {
    this.elements = [];
    this.selectedElements = [];
    this.saveState();
    this.needsRender = true;
  }

  // --- Tools & Cursor ---
  setTool(tool, btnElement) {
    this.currentTool = tool;
    if (tool !== 'select') this.selectedElements = []; // clear selection if not select tool
    document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    if (btnElement) btnElement.classList.add('active');
    this.updateCursor();
    this.needsRender = true;
  }

  updateCursor() {
    if (this.isSpacePressed) {
      this.canvas.style.cursor = this.isPanning ? 'grabbing' : 'grab';
    } else if (this.currentTool === 'select') {
      this.canvas.style.cursor = 'default';
    } else if (this.currentTool === 'pen' || this.currentTool === 'eraser') {
      const size = Math.max(8, parseInt(this.sizePicker.value) * this.camera.zoom);
      const color = this.currentTool === 'eraser' ? '#999999' : this.colorPicker.value;
      const isEraser = this.currentTool === 'eraser';
      
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size/2}" cy="${size/2}" r="${(size/2) - 1}" fill="none" stroke="${color}" stroke-width="1.5" stroke-dasharray="${isEraser ? '2,2' : 'none'}"/>
      </svg>`;
      const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
      this.canvas.style.cursor = `url('${dataUrl}') ${size/2} ${size/2}, crosshair`;
    } else {
      this.canvas.style.cursor = 'crosshair';
    }
  }

  bindTools() {
    this.btnSelect = document.getElementById('btn-select');
    this.btnPen = document.getElementById('btn-pen');
    this.btnEraser = document.getElementById('btn-eraser');
    
    if(this.btnSelect) this.btnSelect.addEventListener('click', () => this.setTool('select', this.btnSelect));
    this.btnPen.addEventListener('click', () => this.setTool('pen', this.btnPen));
    this.btnEraser.addEventListener('click', () => this.setTool('eraser', this.btnEraser));
    
    this.btnShapeTrigger = document.getElementById('btn-shape-trigger');
    this.shapePopover = document.getElementById('shape-popover');
    this.currentShapeIcon = document.getElementById('current-shape-icon');

    if (this.btnShapeTrigger) {
      this.btnShapeTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        this.shapePopover.classList.toggle('show');
        if (this.currentShapeIcon.innerHTML.includes('rect')) {
           this.setTool('rect', this.btnShapeTrigger);
        } else {
           this.setTool('circle', this.btnShapeTrigger);
        }
      });
      
      document.addEventListener('click', (e) => {
        if (!this.btnShapeTrigger.contains(e.target) && !this.shapePopover.contains(e.target)) {
          this.shapePopover.classList.remove('show');
        }
      });
    }

    this.btnRect.addEventListener('click', () => {
       this.setTool('rect', this.btnShapeTrigger);
       this.currentShapeIcon.innerHTML = `<rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>`;
       if (this.shapePopover) this.shapePopover.classList.remove('show');
    });
    this.btnCircle.addEventListener('click', () => {
       this.setTool('circle', this.btnShapeTrigger);
       this.currentShapeIcon.innerHTML = `<circle cx="12" cy="12" r="10"></circle>`;
       if (this.shapePopover) this.shapePopover.classList.remove('show');
    });
    
    const colorBtns = document.querySelectorAll('.color-btn');
    const colorTrigger = document.getElementById('btn-color-trigger');
    const colorPopover = document.getElementById('color-popover');
    const colorIndicator = document.getElementById('current-color-indicator');
    
    if (colorTrigger) {
      colorTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        colorPopover.classList.toggle('show');
      });
      
      document.addEventListener('click', (e) => {
        if (!colorTrigger.contains(e.target) && !colorPopover.contains(e.target)) {
          colorPopover.classList.remove('show');
        }
      });
    }

    colorBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        if (btn.classList.contains('custom-color-trigger')) {
           return; // let it open the native picker
        }
        colorBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        const selectedColor = btn.getAttribute('data-color');
        this.colorPicker.value = selectedColor;
        if (colorIndicator) colorIndicator.style.background = selectedColor;
        
        this.updateCursor();
        this.needsRender = true;
        if (colorPopover) colorPopover.classList.remove('show');
      });
    });

    this.colorPicker.addEventListener('input', (e) => {
      colorBtns.forEach(b => b.classList.remove('active'));
      const customTrigger = document.querySelector('.custom-color-trigger');
      if (customTrigger) {
        customTrigger.classList.add('active');
        customTrigger.style.background = e.target.value;
      }
      if (colorIndicator) colorIndicator.style.background = e.target.value;
      
      this.updateCursor();
      this.needsRender = true;
    });
    
    this.sizePicker.addEventListener('input', () => { this.updateCursor(); this.needsRender = true; });
    
    this.btnUndo.addEventListener('click', () => this.undo());
    this.btnClear.addEventListener('click', () => this.clear());
    
    this.imageUpload.addEventListener('change', (e) => this.handleImageUpload(e));
  }

  // --- Image Handling ---
  preloadImages(elements) {
    elements.forEach(el => {
      if (el.type === 'image' && !this.imageCache[el.src]) {
        const img = new Image();
        img.onload = () => this.needsRender = true;
        img.src = el.src;
        this.imageCache[el.src] = img;
      }
    });
  }

  handleImageUpload(e) {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const src = event.target.result;
        const img = new Image();
        img.onload = () => {
          this.imageCache[src] = img;
          const viewCenterX = (this.canvas.width / 2 - this.camera.x) / this.camera.zoom;
          const viewCenterY = (this.canvas.height / 2 - this.camera.y) / this.camera.zoom;
          
          this.elements.push({
            type: 'image',
            src: src,
            x: viewCenterX - (img.width / 2),
            y: viewCenterY - (img.height / 2),
            w: img.width,
            h: img.height
          });
          
          this.saveState();
          this.needsRender = true;
        };
        img.src = src;
      };
      reader.readAsDataURL(file);
    }
  }

  // --- Coordinate Math ---
  getCursorPosition(e) {
    if (e.touches && e.touches.length > 0) {
      return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
    return { x: e.clientX, y: e.clientY };
  }

  getWorldCoords(screenX, screenY) {
    return {
      x: (screenX - this.camera.x) / this.camera.zoom,
      y: (screenY - this.camera.y) / this.camera.zoom
    };
  }

  // --- Input Events ---
  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !this.isSpacePressed) {
        this.isSpacePressed = true;
        this.updateCursor();
      }
      if ((e.code === 'Delete' || e.code === 'Backspace') && this.selectedElements.length > 0) {
        this.elements = this.elements.filter(el => !this.selectedElements.includes(el));
        this.selectedElements = [];
        this.saveState();
        this.needsRender = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.isSpacePressed = false;
        this.updateCursor();
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomSensitivity = 0.001;
      const zoomDelta = -e.deltaY * zoomSensitivity;
      const newZoom = Math.min(Math.max(0.1, this.camera.zoom + zoomDelta), 5);
      
      const mouse = this.getCursorPosition(e);
      const mouseWorld = this.getWorldCoords(mouse.x, mouse.y);
      
      this.camera.zoom = newZoom;
      this.camera.x = mouse.x - (mouseWorld.x * newZoom);
      this.camera.y = mouse.y - (mouseWorld.y * newZoom);
      
      this.updateCursor();
      this.needsRender = true;
    }, { passive: false });

    this.canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length > 1) e.preventDefault();
    }, { passive: false });
    
    this.canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length > 1 || this.isPanning || (this.isDrawing && this.currentTool === 'select')) {
        e.preventDefault();
      }
    }, { passive: false });

    const pointerDown = (e) => {
      this.activePointers.set(e.pointerId, e);
      
      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.initialPinchDistance = Math.hypot(pts[0].clientX - pts[1].clientX, pts[0].clientY - pts[1].clientY);
        
        if (this.currentTool === 'select' && this.selectedElements.length > 0 && this.isDrawing) {
          this.transformAction = 'pinch-scale';
          this.isPanning = false;
          // Center of the pinch will be the center of the bounding box
          this.transformOrigin = { 
            x: this.originalSelectionBox.x + this.originalSelectionBox.w / 2, 
            y: this.originalSelectionBox.y + this.originalSelectionBox.h / 2 
          };
          this.originalElementsState = JSON.parse(JSON.stringify(this.selectedElements));
        } else {
          this.isPanning = true;
          this.isDrawing = false;
          this.isMarqueeSelecting = false;
          this.currentElement = null; // Cancel any active drawing
          
          this.startX = (pts[0].clientX + pts[1].clientX) / 2;
          this.startY = (pts[0].clientY + pts[1].clientY) / 2;
          this.initialZoom = this.camera.zoom;
        }
        return;
      }
      
      const pos = this.getCursorPosition(e);
      const isMiddleClick = e.button === 1;
      
      if (this.isSpacePressed || isMiddleClick) {
        this.isPanning = true;
        this.startX = pos.x;
        this.startY = pos.y;
        this.updateCursor();
        return;
      }
      
      const worldPos = this.getWorldCoords(pos.x, pos.y);
      this.startX = worldPos.x;
      this.startY = worldPos.y;

      if (this.currentTool === 'select') {
        const box = this.computeBoundingBox(this.selectedElements);
        const handle = this.getHitHandle(worldPos.x, worldPos.y, box);
        
        if (handle) {
          this.transformAction = handle;
          this.transformOrigin = { x: worldPos.x, y: worldPos.y };
          this.originalSelectionBox = { ...box };
          this.originalElementsState = JSON.parse(JSON.stringify(this.selectedElements));
          this.isDrawing = true; // Act as dragging
          return;
        }
        
        const hit = this.getHitElement(worldPos.x, worldPos.y);
        if (hit) {
          // If hit element is already selected, don't clear selection (for dragging multiple)
          if (!this.selectedElements.includes(hit)) {
            this.selectedElements = [hit];
          }
          this.transformAction = 'translate';
          this.transformOrigin = { x: worldPos.x, y: worldPos.y };
          this.originalSelectionBox = this.computeBoundingBox(this.selectedElements);
          this.originalElementsState = JSON.parse(JSON.stringify(this.selectedElements));
          this.isDrawing = true;
        } else {
          this.selectedElements = [];
          this.isMarqueeSelecting = true;
          this.marqueeStart = { x: worldPos.x, y: worldPos.y };
          this.marqueeCurrent = { x: worldPos.x, y: worldPos.y };
          this.isDrawing = true;
        }
        this.needsRender = true;
        return;
      }
      
      if (e.button === 0 || e.touches) {
        this.isDrawing = true;
        const size = parseInt(this.sizePicker.value);
        const color = this.currentTool === 'eraser' ? '#ffffff' : this.colorPicker.value;

        if (this.currentTool === 'eraser') {
          const hit = this.getHitElement(worldPos.x, worldPos.y);
          if (hit) {
            this.elements = this.elements.filter(el => el !== hit);
            this.selectedElements = this.selectedElements.filter(el => el !== hit);
            this.needsRender = true;
          }
        } else if (this.currentTool === 'pen') {
          this.currentElement = {
            type: 'path',
            color: color,
            size: size,
            points: [worldPos]
          };
        } else if (this.currentTool === 'rect') {
          this.currentElement = { type: 'rect', color, size, x: worldPos.x, y: worldPos.y, w: 0, h: 0 };
        } else if (this.currentTool === 'circle') {
          this.currentElement = { type: 'circle', color, size, x: worldPos.x, y: worldPos.y, r: 0 };
        }
      }
    };

    const pointerMove = (e) => {
      const pos = this.getCursorPosition(e);
      
      if (this.isPanning) {
        this.camera.x += (pos.x - this.startX);
        this.camera.y += (pos.y - this.startY);
        this.startX = pos.x;
        this.startY = pos.y;
        this.needsRender = true;
        return;
      }

      const worldPos = this.getWorldCoords(pos.x, pos.y);
      
      if (this.isMarqueeSelecting) {
        this.marqueeCurrent = { x: worldPos.x, y: worldPos.y };
        this.needsRender = true;
        return;
      }

      // Transform logic (Select tool)
      if (this.currentTool === 'select' && this.isDrawing && this.transformAction) {
        const dx = worldPos.x - this.transformOrigin.x;
        const dy = worldPos.y - this.transformOrigin.y;
        
        if (this.transformAction === 'translate') {
          for (let i = 0; i < this.selectedElements.length; i++) {
            const el = this.selectedElements[i];
            const orig = this.originalElementsState[i];
            if (el.type === 'path' || el.type === 'eraser') {
              for (let j = 0; j < el.points.length; j++) {
                el.points[j].x = orig.points[j].x + dx;
                el.points[j].y = orig.points[j].y + dy;
              }
            } else {
              el.x = orig.x + dx;
              el.y = orig.y + dy;
            }
          }
        } else if (this.transformAction === 'pinch-scale') {
          const pts = Array.from(this.activePointers.values());
          if (pts.length === 2 && this.initialPinchDistance > 0) {
            const currentDistance = Math.hypot(pts[0].clientX - pts[1].clientX, pts[0].clientY - pts[1].clientY);
            const scale = currentDistance / this.initialPinchDistance;
            const ob = this.originalSelectionBox;
            
            const newW = ob.w * scale;
            const newH = ob.h * scale;
            const newX = this.transformOrigin.x - newW / 2;
            const newY = this.transformOrigin.y - newH / 2;
            
            const scaleX = scale;
            const scaleY = scale;
            
            for (let i = 0; i < this.selectedElements.length; i++) {
              const el = this.selectedElements[i];
              const orig = this.originalElementsState[i];
              if (el.type === 'path' || el.type === 'eraser') {
                for (let j = 0; j < el.points.length; j++) {
                  el.points[j].x = newX + (orig.points[j].x - ob.x) * scaleX;
                  el.points[j].y = newY + (orig.points[j].y - ob.y) * scaleY;
                }
                if (orig.size) el.size = orig.size * scaleX;
              } else if (el.type === 'rect' || el.type === 'image') {
                el.x = newX + (orig.x - ob.x) * scaleX;
                el.y = newY + (orig.y - ob.y) * scaleY;
                el.w = orig.w * scaleX;
                el.h = orig.h * scaleY;
                if (orig.size) el.size = orig.size * scaleX;
              } else if (el.type === 'circle') {
                el.x = newX + (orig.x - ob.x) * scaleX;
                el.y = newY + (orig.y - ob.y) * scaleY;
                el.r = orig.r * scaleX;
                if (orig.size) el.size = orig.size * scaleX;
              }
            }
          }
        } else if (this.transformAction.startsWith('scale')) {
          const ob = this.originalSelectionBox;
          const dir = this.transformAction.split('-')[1]; // 'tl', 'tr', 'bl', 'br'
          
          let newW = ob.w;
          let newH = ob.h;
          let newX = ob.x;
          let newY = ob.y;
          
          if (dir.includes('r')) newW += dx;
          if (dir.includes('l')) { newW -= dx; newX += dx; }
          if (dir.includes('b')) newH += dy;
          if (dir.includes('t')) { newH -= dy; newY += dy; }
          
          if (newW < 10) { newW = 10; if (dir.includes('l')) newX = ob.x + ob.w - 10; }
          if (newH < 10) { newH = 10; if (dir.includes('t')) newY = ob.y + ob.h - 10; }
          
          // Force proportional scale by picking the axis that changed the most
          const diffX = Math.abs(newW - ob.w);
          const diffY = Math.abs(newH - ob.h);
          const scale = diffX > diffY ? (newW / ob.w) : (newH / ob.h);
          
          newW = ob.w * scale;
          newH = ob.h * scale;
          
          if (dir.includes('l')) newX = ob.x + ob.w - newW;
          if (dir.includes('t')) newY = ob.y + ob.h - newH;
          
          const scaleX = scale;
          const scaleY = scale;
          
          for (let i = 0; i < this.selectedElements.length; i++) {
            const el = this.selectedElements[i];
            const orig = this.originalElementsState[i];
            if (el.type === 'path' || el.type === 'eraser') {
              for (let j = 0; j < el.points.length; j++) {
                el.points[j].x = newX + (orig.points[j].x - ob.x) * scaleX;
                el.points[j].y = newY + (orig.points[j].y - ob.y) * scaleY;
              }
              if (orig.size) el.size = orig.size * scaleX;
            } else if (el.type === 'rect' || el.type === 'image') {
              el.x = newX + (orig.x - ob.x) * scaleX;
              el.y = newY + (orig.y - ob.y) * scaleY;
              el.w = orig.w * scaleX;
              el.h = orig.h * scaleY;
              if (orig.size) el.size = orig.size * scaleX;
            } else if (el.type === 'circle') {
              el.x = newX + (orig.x - ob.x) * scaleX;
              el.y = newY + (orig.y - ob.y) * scaleY;
              el.r = orig.r * scaleX;
              if (orig.size) el.size = orig.size * scaleX;
            }
          }
        }
        this.needsRender = true;
        return;
      }
      
      // Drawing Logic
      if (!this.isDrawing) return;
      
      if (this.currentTool === 'eraser') {
        const hit = this.getHitElement(worldPos.x, worldPos.y);
        if (hit) {
          this.elements = this.elements.filter(el => el !== hit);
          this.selectedElements = this.selectedElements.filter(el => el !== hit);
          this.needsRender = true;
        }
        return;
      }
      
      if (!this.currentElement) return;

      if (this.currentElement.type === 'path' || this.currentElement.type === 'eraser') {
        if (typeof e.getCoalescedEvents === 'function') {
          const events = e.getCoalescedEvents();
          for (let evt of events) {
            const p = this.getCursorPosition(evt);
            this.currentElement.points.push(this.getWorldCoords(p.x, p.y));
          }
        } else {
          this.currentElement.points.push(worldPos);
        }
      } else if (this.currentElement.type === 'rect') {
        this.currentElement.w = worldPos.x - this.startX;
        this.currentElement.h = worldPos.y - this.startY;
      } else if (this.currentElement.type === 'circle') {
        this.currentElement.r = Math.sqrt(Math.pow(worldPos.x - this.startX, 2) + Math.pow(worldPos.y - this.startY, 2));
      }
      
      this.needsRender = true;
    };

    const pointerUp = (e) => {
      if (this.isPanning) {
        this.isPanning = false;
        this.updateCursor();
        return;
      }

      if (this.isMarqueeSelecting) {
        this.isMarqueeSelecting = false;
        this.isDrawing = false;
        
        const mx = Math.min(this.marqueeStart.x, this.marqueeCurrent.x);
        const my = Math.min(this.marqueeStart.y, this.marqueeCurrent.y);
        const mw = Math.abs(this.marqueeStart.x - this.marqueeCurrent.x);
        const mh = Math.abs(this.marqueeStart.y - this.marqueeCurrent.y);
        
        if (mw > 5 && mh > 5) {
          this.selectedElements = this.elements.filter(el => {
             const box = this.computeBoundingBox([el]);
             if (!box) return false;
             return !(box.x > mx + mw || box.x + box.w < mx || box.y > my + mh || box.y + box.h < my);
          });
        }
        this.needsRender = true;
        return;
      }

      if (this.currentTool === 'select' && this.isDrawing) {
        this.isDrawing = false;
        if (this.transformAction) {
          this.saveState();
          this.transformAction = null;
        }
        return;
      }
      
      if (this.isDrawing && this.currentElement) {
        this.elements.push(this.currentElement);
        this.currentElement = null;
        this.isDrawing = false;
        this.saveState();
        this.needsRender = true;
      } else if (this.isDrawing && this.currentTool === 'eraser') {
        this.isDrawing = false;
        this.saveState();
        this.needsRender = true;
      }
    };

    this.canvas.addEventListener('mousedown', pointerDown);
    this.canvas.addEventListener('mousemove', pointerMove);
    this.canvas.addEventListener('mouseup', pointerUp);
    this.canvas.addEventListener('mouseout', pointerUp);

    this.canvas.addEventListener('touchstart', (e) => { e.preventDefault(); pointerDown(e); }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => { e.preventDefault(); pointerMove(e); }, { passive: false });
    this.canvas.addEventListener('touchend', pointerUp);
  }
}
