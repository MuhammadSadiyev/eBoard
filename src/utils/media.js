import { jsPDF } from 'jspdf';

export class MediaExporter {
  constructor(board) {
    this.board = board;
    this.canvas = board.canvas;
    this.recorder = null;
    this.chunks = [];
    this.isRecording = false;
    
    // UI Elements
    this.btnRecord = document.getElementById('btn-record');
    this.btnExportPdf = document.getElementById('btn-export-pdf');
    
    this.bindEvents();
  }

  bindEvents() {
    this.btnRecord.addEventListener('click', () => this.toggleRecording());
    this.btnExportPdf.addEventListener('click', () => this.exportPdf());
  }

  async toggleRecording() {
    if (this.isRecording) {
      this.stopRecording();
    } else {
      await this.startRecording();
    }
  }

  async startRecording() {
    try {
      // Get canvas stream (30 fps)
      const canvasStream = this.canvas.captureStream(30);
      
      // Get mic stream
      let micStream;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        console.warn('Microphone access denied or not available.', err);
        alert('Ovoz yozib olish uchun mikrofon ruxsati berilmadi. Faqat ekran yozib olinadi.');
      }
      
      // Combine streams
      const tracks = [...canvasStream.getTracks()];
      if (micStream) {
        tracks.push(...micStream.getAudioTracks());
      }
      
      const combinedStream = new MediaStream(tracks);
      
      this.recorder = new MediaRecorder(combinedStream, { mimeType: 'video/webm' });
      this.chunks = [];
      
      this.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          this.chunks.push(e.data);
        }
      };
      
      this.recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `eBoard-Record-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        
        // Stop all tracks
        combinedStream.getTracks().forEach(track => track.stop());
      };
      
      this.recorder.start();
      this.isRecording = true;
      this.btnRecord.classList.add('recording');
      
    } catch (e) {
      console.error('Recording error:', e);
      alert('Yozib olishda xatolik yuz berdi.');
    }
  }

  stopRecording() {
    if (this.recorder && this.isRecording) {
      this.recorder.stop();
      this.isRecording = false;
      this.btnRecord.classList.remove('recording');
    }
  }

  exportPdf() {
    try {
      let elementsToExport = this.board.elements;
      if (this.board.selectedElements && this.board.selectedElements.length > 0) {
        elementsToExport = this.board.selectedElements;
      }
      
      if (elementsToExport.length === 0) {
        alert("Eksport qilish uchun hech narsa yo'q!");
        return;
      }
      
      const box = this.board.computeBoundingBox(elementsToExport);
      if (!box) return;
      
      const padding = 40;
      box.x -= padding;
      box.y -= padding;
      box.w += padding * 2;
      box.h += padding * 2;
      
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = box.w;
      tempCanvas.height = box.h;
      const tCtx = tempCanvas.getContext('2d');
      
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
      
      tCtx.translate(-box.x, -box.y);
      tCtx.lineCap = 'round';
      tCtx.lineJoin = 'round';
      
      for (const el of elementsToExport) {
        if (el.type === 'path' || el.type === 'eraser') {
          if (el.points.length === 0) continue;
          tCtx.beginPath();
          tCtx.lineWidth = el.size;
          tCtx.strokeStyle = el.color;
          tCtx.moveTo(el.points[0].x, el.points[0].y);
          for (let i = 1; i < el.points.length; i++) {
            tCtx.lineTo(el.points[i].x, el.points[i].y);
          }
          tCtx.stroke();
        } 
        else if (el.type === 'rect') {
          tCtx.beginPath();
          tCtx.lineWidth = el.size;
          tCtx.strokeStyle = el.color;
          tCtx.rect(el.x, el.y, el.w, el.h);
          tCtx.stroke();
        }
        else if (el.type === 'circle') {
          tCtx.beginPath();
          tCtx.lineWidth = el.size;
          tCtx.strokeStyle = el.color;
          tCtx.arc(el.x, el.y, el.r, 0, 2 * Math.PI);
          tCtx.stroke();
        }
        else if (el.type === 'image') {
          const img = this.board.imageCache[el.src];
          if (img) {
            tCtx.drawImage(img, el.x, el.y, el.w, el.h);
          }
        }
      }
      
      const dataUrl = tempCanvas.toDataURL('image/jpeg', 1.0);
      const orientation = tempCanvas.width > tempCanvas.height ? 'l' : 'p';
      const pdf = new jsPDF({
        orientation: orientation,
        unit: 'px',
        format: [tempCanvas.width, tempCanvas.height]
      });
      
      pdf.addImage(dataUrl, 'JPEG', 0, 0, tempCanvas.width, tempCanvas.height);
      pdf.save(`eBoard-${Date.now()}.pdf`);
      
    } catch (e) {
      console.error('PDF Export Error:', e);
      alert('PDF yaratishda xatolik yuz berdi.');
    }
  }
}
