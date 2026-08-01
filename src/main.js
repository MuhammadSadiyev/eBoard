import './styles/style.css';
import { BoardCanvas } from './core/canvas.js';
import { BoardStorage } from './utils/storage.js';
import { MediaExporter } from './utils/media.js';

// --- PWA Setup & Service Worker ---
let newWorker;
const updateToast = document.getElementById('update-toast');
const btnUpdateApp = document.getElementById('btn-update-app');

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      console.log('SW registered: ', registration.scope);
      
      registration.addEventListener('updatefound', () => {
        newWorker = registration.installing;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            updateToast.style.display = 'flex';
          }
        });
      });
    }).catch(err => console.log('SW registration failed', err));
  });

  let refreshing;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    window.location.reload();
    refreshing = true;
  });
}

if (btnUpdateApp) {
  btnUpdateApp.addEventListener('click', () => {
    if (newWorker) {
      newWorker.postMessage({ type: 'SKIP_WAITING' });
    }
  });
}

// --- Install Prompt Logic ---
let deferredPrompt;
const installAlert = document.getElementById('install-alert');
const btnInstallAccept = document.getElementById('btn-install-accept');
const btnInstallCancel = document.getElementById('btn-install-cancel');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installAlert.style.display = 'flex';
});

btnInstallCancel.addEventListener('click', () => installAlert.style.display = 'none');
btnInstallAccept.addEventListener('click', async () => {
  installAlert.style.display = 'none';
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  }
});

// --- Core App Logic ---
let board;
const storage = new BoardStorage();
let currentBoardId = 'default';

// --- Boards UI Elements ---
const btnBoards = document.getElementById('btn-boards');
const boardsModal = document.getElementById('boards-modal');
const btnCloseBoards = document.getElementById('btn-close-boards');
const boardsList = document.getElementById('boards-list');
const btnNewBoard = document.getElementById('btn-new-board');

const bootApp = async () => {
  setTimeout(() => {
    document.getElementById('loader').style.opacity = '0';
    setTimeout(() => {
      document.getElementById('loader').style.display = 'none';
      document.getElementById('app').style.display = 'block';
      initApp();
    }, 500);
  }, 1000);
};

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}

async function initApp() {
  board = new BoardCanvas('board-canvas');
  const mediaExporter = new MediaExporter(board);
  await storage.init();
  
  // Hook save mechanism into BoardCanvas
  // We'll override the saveState or add an event when user stops drawing
  const originalSaveState = board.saveState.bind(board);
  board.saveState = async () => {
    originalSaveState();
    await saveCurrentBoard();
  };

  // Load latest board or default
  const boards = await storage.listBoards();
  if (boards.length > 0) {
    await loadBoard(boards[0].id);
  } else {
    await saveCurrentBoard(); // Save initial blank state
  }

  // Bind Modals
  btnBoards.addEventListener('click', openBoardsModal);
  btnCloseBoards.addEventListener('click', () => boardsModal.style.display = 'none');
  btnNewBoard.addEventListener('click', createNewBoard);
}

async function saveCurrentBoard() {
  const saveData = {
    elements: JSON.parse(JSON.stringify(board.elements)),
    camera: JSON.parse(JSON.stringify(board.camera))
  };
  const boardName = currentBoardId === 'default' ? 'Mening doskam' : `Doska ${currentBoardId.slice(0, 4)}`;
  await storage.saveBoard(currentBoardId, boardName, saveData);
}

async function loadBoard(id) {
  const b = await storage.getBoard(id);
  if (b) {
    currentBoardId = b.id;
    
    // Load elements and camera
    if (b.dataUrl && typeof b.dataUrl === 'object') {
      board.elements = b.dataUrl.elements || [];
      board.camera = b.dataUrl.camera || { x: 0, y: 0, zoom: 1 };
    } else {
      // Fallback for old bitmap boards
      board.elements = [];
      board.camera = { x: 0, y: 0, zoom: 1 };
      if (typeof b.dataUrl === 'string') {
        board.elements.push({
          type: 'image',
          src: b.dataUrl,
          x: 0, y: 0, w: window.innerWidth, h: window.innerHeight
        });
      }
    }
    
    board.preloadImages(board.elements);
    board.history = [JSON.parse(JSON.stringify(board.elements))]; // Reset undo history
    board.needsRender = true;
  }
}

async function createNewBoard() {
  currentBoardId = Date.now().toString();
  board.clear(); // This will trigger saveCurrentBoard due to override
  await saveCurrentBoard();
  await openBoardsModal(); // Refresh list
}

async function openBoardsModal() {
  const boards = await storage.listBoards();
  boardsList.innerHTML = '';
  
  boards.forEach(b => {
    const d = new Date(b.updatedAt);
    const div = document.createElement('div');
    div.className = `board-item ${b.id === currentBoardId ? 'active' : ''}`;
    div.innerHTML = `
      <div class="board-info">
        <h4>${b.name}</h4>
        <p>Yangilangan: ${d.toLocaleString()}</p>
      </div>
      <button class="btn-delete-board" data-id="${b.id}" title="O'chirish">&times;</button>
    `;
    
    div.addEventListener('click', async (e) => {
      if (e.target.classList.contains('btn-delete-board')) return;
      await loadBoard(b.id);
      boardsModal.style.display = 'none';
    });

    const delBtn = div.querySelector('.btn-delete-board');
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (confirm("Bu doskani o'chirmoqchimisiz?")) {
        await storage.deleteBoard(b.id);
        if (b.id === currentBoardId) {
          await createNewBoard();
        } else {
          await openBoardsModal();
        }
      }
    });

    boardsList.appendChild(div);
  });
  
  boardsModal.style.display = 'flex';
}
