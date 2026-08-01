const DB_NAME = 'eBoardDB';
const STORE_NAME = 'boards';

export class BoardStorage {
  constructor() {
    this.db = null;
  }

  async init() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      
      request.onerror = (e) => reject("IndexedDB error: " + e.target.errorCode);
      
      request.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(this.db);
      };
      
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };
    });
  }

  async saveBoard(id, name, canvasDataUrl) {
    if (!this.db) await this.init();
    
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      
      const boardData = {
        id: id,
        name: name,
        dataUrl: canvasDataUrl,
        updatedAt: new Date().getTime()
      };
      
      const request = store.put(boardData);
      request.onsuccess = () => resolve(boardData);
      request.onerror = (e) => reject(e);
    });
  }

  async getBoard(id) {
    if (!this.db) await this.init();
    
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([STORE_NAME], 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(id);
      
      request.onsuccess = (e) => resolve(e.target.result);
      request.onerror = (e) => reject(e);
    });
  }

  async listBoards() {
    if (!this.db) await this.init();
    
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([STORE_NAME], 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const index = store.index('updatedAt');
      const request = index.getAll();
      
      request.onsuccess = (e) => {
        // Return sorted by most recent
        const boards = e.target.result.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(boards);
      };
      request.onerror = (e) => reject(e);
    });
  }

  async deleteBoard(id) {
    if (!this.db) await this.init();
    
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.delete(id);
      
      request.onsuccess = () => resolve(true);
      request.onerror = (e) => reject(e);
    });
  }
}
