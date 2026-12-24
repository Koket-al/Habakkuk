import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiRequest,
  createAdditionalWorkspaceKey,
  getOrCreateWorkspaceKey,
  getSavedWorkspaceKeys,
  MAX_WORKSPACE_KEYS,
  removeSavedWorkspaceKey,
  renameSavedWorkspaceKey,
  setStoredWorkspaceKey
} from '../utils/api.js';

const WorkspaceContext = createContext(null);

export function WorkspaceProvider({ children }) {
  const [workspaceKey, setWorkspaceKey] = useState(() => getOrCreateWorkspaceKey());
  const [savedKeys, setSavedKeys] = useState(() => getSavedWorkspaceKeys());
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

  const switchWorkspaceKey = useCallback((nextKey, username = '') => {
    const res = setStoredWorkspaceKey(nextKey, username);
    setWorkspaceKey(res.activeKey);
    setSavedKeys(res.keys);
    return res.activeKey;
  }, []);

  const rotateWorkspaceKey = useCallback((username = '') => {
    const res = createAdditionalWorkspaceKey(username);
    setWorkspaceKey(res.activeKey);
    setSavedKeys(res.keys);
    return res;
  }, []);

  const renameWorkspaceProfile = useCallback((targetKey, nextUsername) => {
    const updated = renameSavedWorkspaceKey(targetKey, nextUsername);
    setSavedKeys(updated);
    return updated;
  }, []);

  const removeWorkspaceKey = useCallback((targetKey) => {
    const res = removeSavedWorkspaceKey(targetKey);
    setWorkspaceKey(res.activeKey);
    setSavedKeys(res.keys);
    return res;
  }, []);

  const activeWorkspaceProfile =
    savedKeys.find((item) => item.key === workspaceKey) || savedKeys[0] || { key: workspaceKey, username: 'User 1' };

  return (
    <WorkspaceContext.Provider
      value={{
        workspaceKey,
        savedKeys,
        maxSavedKeys: MAX_WORKSPACE_KEYS,
        activeWorkspaceProfile,
        switchWorkspaceKey,
        rotateWorkspaceKey,
        renameWorkspaceProfile,
        removeWorkspaceKey,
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

