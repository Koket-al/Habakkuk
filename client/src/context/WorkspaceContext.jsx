import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiRequest,
  getOrCreateWorkspaceKey,
  setStoredWorkspaceKey
} from '../utils/api.js';

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const [workspaceKey, setWorkspaceKey] = useState(() => getOrCreateWorkspaceKey());
  const [health, setHealth] = useState(null);
  const [books, setBooks] = useState([]);
  const [wakingUp, setWakingUp] = useState(false);

  const refreshHealthAndBooks = useCallback(async () => {
    try {
      const [h, b] = await Promise.all([
        apiRequest('/api/health', {}, { onWakeup: setWakingUp }),
        apiRequest('/api/books', {}, { onWakeup: setWakingUp })
      ]);
      setHealth(h);
      setBooks(b.books || []);
    } catch (err) {
      console.error('[init]', err.message);
    }
  }, []);

  useEffect(() => {
    refreshHealthAndBooks();
  }, [refreshHealthAndBooks]);

  const switchWorkspaceKey = useCallback((nextKey) => {
    const valid = setStoredWorkspaceKey(nextKey);
    setWorkspaceKey(valid);
    return valid;
  }, []);

  const rotateWorkspaceKey = useCallback(() => {
    const fresh = crypto.randomUUID();
    setStoredWorkspaceKey(fresh);
    setWorkspaceKey(fresh);
    return fresh;
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        workspaceKey,
        switchWorkspaceKey,
        rotateWorkspaceKey,
        health,
        books,
        wakingUp,
        setWakingUp,
        refreshHealthAndBooks
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}

